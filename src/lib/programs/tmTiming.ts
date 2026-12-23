import { trainingMaxFor } from './maxes';
import type { TrainingMaxChange } from '../supabase';
import type { LiftId } from './types';

// When a training max change takes effect. The week 3 AMRAP writes the new max
// to the profile straight away, but the wave it was tested in (deload included)
// keeps running on the old one. Pure: derived from the change history.

/** True for a change an AMRAP made, which closes a wave. Manual edits don't. */
export function closesWave(c: TrainingMaxChange): boolean {
  return c.cycle_index != null && (c.reason === 'increase' || c.reason === 'hold' || c.reason === 'decrease');
}

/**
 * AMRAP changes for a lift since the last restart, oldest first. A restart
 * numbers waves from 0 again, so older rows say nothing about these waves.
 */
function closingChanges(changes: TrainingMaxChange[], lift: LiftId, restartedAt?: string | null): TrainingMaxChange[] {
  const since = restartedAt ? Date.parse(restartedAt) : 0;
  return changes
    .filter(c => c.lift === lift && closesWave(c) && Date.parse(c.created_at) >= since)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export interface WaveTmArgs {
  changes: TrainingMaxChange[];
  lift: LiftId;
  /** block.cycleIndex of the wave asked about. */
  cycleIndex: number | undefined;
  restartedAt?: string | null;
}

/** The change that closed this wave, if its AMRAP has been logged. */
export function changeClosingWave({ changes, lift, cycleIndex, restartedAt }: WaveTmArgs): TrainingMaxChange | null {
  if (cycleIndex == null) return null;
  return closingChanges(changes, lift, restartedAt).find(c => c.cycle_index === cycleIndex) ?? null;
}

/** The training max a wave runs on, given the profile's current one. */
export function trainingMaxForWave(args: WaveTmArgs & { currentTm: number }): number {
  const { currentTm, cycleIndex, changes, lift, restartedAt } = args;
  if (cycleIndex == null || currentTm <= 0) return currentTm;
  const closing = closingChanges(changes, lift, restartedAt);
  const latest = closing[closing.length - 1];
  // A profile that no longer matches the last AMRAP change was edited by hand
  // since, and an edit applies right away.
  if (!latest || Number(latest.new_tm) !== Number(currentTm)) return currentTm;
  const first = closing.find(c => (c.cycle_index as number) >= cycleIndex);
  return first?.old_tm != null ? Number(first.old_tm) : currentTm;
}

/** Every lift's training max for one wave. */
export function trainingMaxesForWave(
  profile: Parameters<typeof trainingMaxFor>[0] & { program_restarted_at?: string | null },
  changes: TrainingMaxChange[],
  cycleIndex: number | undefined,
): Record<LiftId, number> {
  const of = (lift: LiftId) => trainingMaxForWave({
    currentTm: trainingMaxFor(profile, lift), changes, lift, cycleIndex, restartedAt: profile.program_restarted_at,
  });
  return { squat: of('squat'), bench: of('bench'), deadlift: of('deadlift'), ohp: of('ohp') };
}

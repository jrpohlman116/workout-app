import type { TrainingMaxChange } from '../supabase';
import { trainingMaxFor } from './maxes';
import type { LiftId } from './types';

// When a training max change takes effect. The week 3 AMRAP writes the new TM
// to the profile at once, but the wave it closes (deload included) stays on the
// TM it started with; the new one is for the next wave. Every screen that shows
// loads for a wave reads the TM through here, not from the profile.

const LIFTS: LiftId[] = ['squat', 'bench', 'deadlift', 'ohp'];
type ProfileFields = Parameters<typeof trainingMaxFor>[0] & { program_restarted_at?: string | null };

/** True for a change made by an AMRAP, as opposed to a starting value or an edit. */
export const isAmrapChange = (c: TrainingMaxChange) =>
  c.reason === 'increase' || c.reason === 'hold' || c.reason === 'decrease';

/** The AMRAP change that closed this wave's training for a lift, if it has happened. */
export function amrapChangeFor(
  changes: TrainingMaxChange[],
  lift: LiftId,
  cycleIndex: number | undefined,
  restartedAt?: string | null,
): TrainingMaxChange | undefined {
  if (cycleIndex == null) return undefined;
  // Wave numbers start over on a restart, so older rows belong to other waves.
  const since = restartedAt ? Date.parse(restartedAt) : 0;
  return changes
    .filter(c => c.lift === lift && c.cycle_index === cycleIndex && isAmrapChange(c) && Date.parse(c.created_at) >= since)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .pop();
}

/** The training max a wave runs on. */
export function waveTrainingMax(
  profile: ProfileFields,
  changes: TrainingMaxChange[],
  lift: LiftId,
  cycleIndex: number | undefined,
): number {
  const current = trainingMaxFor(profile, lift);
  const change = amrapChangeFor(changes, lift, cycleIndex, profile.program_restarted_at);
  // If the profile no longer holds what the AMRAP set, the lifter has edited it
  // since, and the edit wins.
  if (!change || change.old_tm == null || Number(change.new_tm) !== current) return current;
  return Number(change.old_tm);
}

export function waveTrainingMaxes(
  profile: ProfileFields,
  changes: TrainingMaxChange[],
  cycleIndex: number | undefined,
): Partial<Record<LiftId, number>> {
  return Object.fromEntries(LIFTS.map(l => [l, waveTrainingMax(profile, changes, l, cycleIndex)]));
}

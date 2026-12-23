import { supabase, type TrainingMaxChange } from '../supabase';
import { epley } from './fiveThreeOne/engine';
import type { LiftId, TmUpdate } from './types';

/** Arguments for the apply_training_max_change function. */
export interface TmChangeArgs {
  p_lift: LiftId;
  p_new_tm: number;
  p_reason: TmUpdate['reason'];
  p_amrap_weight: number;
  p_amrap_reps: number;
  p_e1rm: number;
  p_explanation: string;
  p_cycle_index: number | null;
}

/** Pure: the history row an AMRAP-driven update writes. e1RM is Epley, to 0.1. */
export function tmChangeArgs(args: {
  lift: LiftId;
  update: TmUpdate;
  topSet: { weight: number; reps: number };
  cycleIndex?: number;
}): TmChangeArgs {
  const { lift, update, topSet, cycleIndex } = args;
  return {
    p_lift: lift,
    p_new_tm: update.newTm,
    p_reason: update.reason,
    p_amrap_weight: topSet.weight,
    p_amrap_reps: topSet.reps,
    p_e1rm: Math.round(epley(topSet.weight, topSet.reps) * 10) / 10,
    p_explanation: update.explanation,
    p_cycle_index: cycleIndex ?? null,
  };
}

/**
 * Applies a training max update after the AMRAP: sets the profile's TM and
 * records the change, in one database call. Holds are recorded too, so the
 * history shows every wave. Throws on failure.
 */
export async function recordTrainingMaxChange(args: Parameters<typeof tmChangeArgs>[0]): Promise<TrainingMaxChange> {
  const { data, error } = await supabase.rpc('apply_training_max_change', tmChangeArgs(args));
  if (error) throw error;
  return data as TrainingMaxChange;
}

/**
 * Records a training max set by hand (or a first one), so the history doesn't
 * fall behind the profile. Call it after the profile has saved, so a failed
 * save never leaves a max half changed. A failure here is logged, not thrown.
 */
export async function recordManualTrainingMax(args: { userId: string; lift: LiftId; previousTm: number; newTm: number }): Promise<void> {
  const { userId, lift, previousTm, newTm } = args;
  if (!(newTm > 0) || newTm === previousTm) return;
  const first = !(previousTm > 0);
  try {
    const { error } = await supabase.from('training_max_changes').insert({
      user_id: userId,
      lift,
      old_tm: first ? null : previousTm,
      new_tm: newTm,
      reason: first ? 'start' : 'manual',
      explanation: first ? 'Starting training max.' : 'Edited by hand.',
    });
    if (error) throw error;
  } catch (error) {
    console.warn('Failed to record the training max change:', error);
  }
}

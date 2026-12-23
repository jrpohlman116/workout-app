import { describe, it, expect, vi } from 'vitest';
import type { TrainingMaxChange } from '../../../lib/supabase';
import type { WeekBlock } from '../../../lib/programs/types';

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

const { changeClosingWave, trainingMaxForWave, trainingMaxesForWave } = await import('../../../lib/programs/tmTiming');
const { getProgram } = await import('../../../lib/programs/registry');
const { waveRows } = await import('../../../lib/progress/program');

const change = (over: Partial<TrainingMaxChange>): TrainingMaxChange => ({
  id: 'x', user_id: 'u', lift: 'squat', old_tm: 240, new_tm: 250, reason: 'increase', amrap_weight: 215, amrap_reps: 3,
  e1rm: null, explanation: null, cycle_index: 0, created_at: '2026-12-22T14:00:00Z', ...over,
});
const at = (cycleIndex: number, changes: TrainingMaxChange[], currentTm = 250, restartedAt?: string) =>
  trainingMaxForWave({ currentTm, changes, lift: 'squat', cycleIndex, restartedAt });

describe('when a training max change takes effect', () => {
  it('keeps the tested wave on the old max and starts the new one next wave', () => {
    expect(at(0, [change({})])).toBe(240);
    expect(at(1, [change({})])).toBe(250);
  });

  it('prescribes the whole finished wave from the old max', () => {
    const program = getProgram('five_three_one');
    const weeks: WeekBlock[] = (['accumulation', 'intensification', 'realization', 'deload'] as const).map((phase, i) => ({
      phase, weekIndex: i, cycleIndex: 0, startDate: new Date(2026, 11, 7 + i * 7), endDate: new Date(2026, 11, 13 + i * 7),
    }));
    const rows = waveRows({ program, weeks, current: weeks[2], lift: 'squat', trainingMax: at(0, [change({})]), unit: 'lb' });
    expect(rows.map(r => r.top)).toEqual(['180 × 5', '205 × 3', '215 × 3+', '155 × 3']);
  });

  it('gives each past wave the max it ran on', () => {
    const changes = [change({}), change({ old_tm: 250, new_tm: 260, cycle_index: 1, created_at: '2027-01-19T14:00:00Z' })];
    expect([at(0, changes, 260), at(1, changes, 260), at(2, changes, 260)]).toEqual([240, 250, 260]);
  });

  it('uses the first change of a wave if it was recorded twice', () => {
    const repeat = change({ old_tm: 250, new_tm: 250, reason: 'hold', created_at: '2026-12-23T14:00:00Z' });
    expect(at(0, [change({}), repeat])).toBe(240);
  });

  it('applies a later hand edit right away', () => {
    expect(at(0, [change({})], 245)).toBe(245);
  });

  it('ignores waves from before a restart', () => {
    expect(at(0, [change({})], 250, '2026-12-23T00:00:00Z')).toBe(250);
    expect(changeClosingWave({ changes: [change({})], lift: 'squat', cycleIndex: 0, restartedAt: '2026-12-23T00:00:00Z' })).toBeNull();
  });

  it('only moves the lift that was tested', () => {
    const profile = { squat_max: 250, bench_max: 180, deadlift_max: 300 };
    expect(trainingMaxesForWave(profile, [change({})], 0)).toEqual({ squat: 240, bench: 180, deadlift: 300, ohp: 0 });
  });
});

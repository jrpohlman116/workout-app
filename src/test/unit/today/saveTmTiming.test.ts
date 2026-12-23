import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { TrainingMaxChange, UserProfile } from '../../../lib/supabase';
import type { WeekBlock } from '../../../lib/programs/types';

const rpc = vi.fn(async () => ({ data: {}, error: null }));
// Every query resolves empty, however it is chained; the insert returns an id.
const query: unknown = new Proxy({}, {
  get: (_, key) => key === 'then'
    ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
    : key === 'single' ? async () => ({ data: { id: 's1' }, error: null }) : () => query,
});
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc, from: () => query } }));

const { saveTodaySession } = await import('../../../lib/today/save');
const { getProgram } = await import('../../../lib/programs/registry');

const block: WeekBlock = { phase: 'realization', weekIndex: 2, cycleIndex: 0, startDate: new Date(0), endDate: new Date(1) };
const save = (tmChanges: TrainingMaxChange[]) => saveTodaySession({
  existingSessionId: null, rows: { session: {}, accessories: [] }, userId: 'u', profile: { current_cycle: 1 } as UserProfile,
  program: getProgram('five_three_one'), lift: 'squat', block, trainingMax: 240, tmChanges, unit: 'lb',
  top: { weight: 215, reps: 3 },
});

describe('training max change on save', () => {
  beforeEach(() => rpc.mockClear());

  it('records the bump from the wave’s max after its AMRAP', async () => {
    const result = await save([]);
    expect(result.tmUpdate).toMatchObject({ previousTm: 240, newTm: 250, applied: true });
    expect(rpc).toHaveBeenCalledWith('apply_training_max_change', expect.objectContaining({ p_new_tm: 250, p_cycle_index: 0 }));
  });

  it('does not count a repeat of the same wave’s AMRAP', async () => {
    const closed = { lift: 'squat', cycle_index: 0, reason: 'increase', old_tm: 240, new_tm: 250, created_at: '2026-12-22T14:00:00Z' } as TrainingMaxChange;
    const result = await save([closed]);
    expect(result.tmUpdate).toBeNull();
    expect(result.tmAlreadyCounted).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});

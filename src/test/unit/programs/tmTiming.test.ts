import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getProgram } from '../../../lib/programs/registry';
import { amrapChangeFor, waveTrainingMax, waveTrainingMaxes } from '../../../lib/programs/waveTm';
import { loggedWeeks, tmBars, tmSummary, waveRows } from '../../../lib/progress/program';
import { saveTodaySession } from '../../../lib/today/save';
import type { TrainingMaxChange, UserProfile } from '../../../lib/supabase';
import type { WeekBlock } from '../../../lib/programs/types';

const db = vi.hoisted(() => ({ changes: [] as unknown[], rpc: vi.fn() }));

vi.mock('../../../lib/supabase', () => {
  // Any query chain; resolves to the table's rows.
  const query = (table: string): unknown => {
    const result = { data: table === 'training_max_changes' ? db.changes : [], error: null };
    const chain: unknown = new Proxy({}, {
      get: (_, key) => {
        if (key === 'then') return (resolve: (v: unknown) => void) => resolve(result);
        if (key === 'single') return () => Promise.resolve({ data: { id: 's1' }, error: null });
        return () => chain;
      },
    });
    return chain;
  };
  return { supabase: { from: query, rpc: db.rpc } };
});

// Squat, TM 240. Week 3 AMRAP 215 x 3 on Dec 22, so the TM goes to 250.
const program = getProgram('five_three_one');
const PLATES = [45, 35, 25, 10, 5, 2.5];
const change = (over: Partial<TrainingMaxChange>): TrainingMaxChange => ({
  id: 'x', user_id: 'u', lift: 'squat', old_tm: 240, new_tm: 250, reason: 'increase', amrap_weight: 215, amrap_reps: 3,
  e1rm: 236.5, explanation: null, cycle_index: 0, created_at: '2026-12-22T14:21:15Z', ...over,
});
// The starting row was backfilled at 250 and the max then set to 240 by hand.
const start = change({ old_tm: null, new_tm: 250, reason: 'start', amrap_weight: null, amrap_reps: null, cycle_index: null, created_at: '2026-11-27T22:00:33Z' });
const rows = [start, change({})];
const profile = { squat_max: 250, program_restarted_at: '2026-11-28T00:54:36Z' };
const weeks: WeekBlock[] = [0, 1].flatMap(cycleIndex =>
  (['accumulation', 'intensification', 'realization', 'deload'] as const).map((phase, i) => ({
    phase, cycleIndex, weekIndex: cycleIndex * 4 + i, startDate: new Date(0), endDate: new Date(1),
  })));
const wave = (current: WeekBlock, logged?: Set<number>) => waveRows({
  program, weeks, current, lift: 'squat', unit: 'lb', plates: PLATES, logged,
  trainingMax: waveTrainingMax(profile, rows, 'squat', current.cycleIndex),
});

describe('when a new training max takes effect', () => {
  it('keeps the whole finished wave, deload included, on the old one', () => {
    expect(wave(weeks[2]).map(r => r.top)).toEqual(['180 × 5', '205 × 3', '215 × 3+', '155 × 3']);
    expect(wave(weeks[3]).map(r => r.top)).toEqual(['180 × 5', '205 × 3', '215 × 3+', '155 × 3']);
  });

  it('applies the new one from the next wave', () => {
    expect(waveTrainingMax(profile, rows, 'squat', 1)).toBe(250);
    expect(wave(weeks[4])[0].top).toBe('190 × 5');
  });

  it('leaves other lifts alone', () => {
    expect(waveTrainingMaxes({ ...profile, bench_max: 150 }, rows, 0)).toMatchObject({ squat: 240, bench: 150 });
  });

  it('lets a later manual edit win', () => {
    expect(waveTrainingMax({ ...profile, squat_max: 235 }, rows, 'squat', 0)).toBe(235);
  });

  it('ignores the same wave number from before a restart', () => {
    expect(amrapChangeFor(rows, 'squat', 0, '2026-12-23T00:00:00Z')).toBeUndefined();
  });

  it('checks off a logged week 3 before the program has moved on', () => {
    const logged = loggedWeeks([{ cycle: 1, week: 3 }], { cycle: 1, week: 3 }, 2);
    expect(wave(weeks[2], logged).map(r => r.state)).toEqual(['done', 'done', 'done', 'upcoming']);
  });
});

describe('training max history after the AMRAP', () => {
  it('shows Dec at 240 and Next at 250, counting the bump once', () => {
    expect(tmBars({ rows, lift: 'squat', waveTm: 240, cycleIndex: 0, restartedAt: profile.program_restarted_at, next: 250 })).toEqual([
      { label: 'Dec', value: 240 }, { label: 'Next', value: 250, next: true },
    ]);
  });

  it('adds a bar for the new wave once it starts', () => {
    const bars = tmBars({ rows, lift: 'squat', waveTm: 250, cycleIndex: 1, next: 260, now: new Date('2027-01-05T12:00:00Z') });
    expect(bars.map(b => [b.label, b.value])).toEqual([['Dec', 240], ['Jan', 250], ['Next', 260]]);
  });

  it('does not report the out-of-date starting row as where the lifter started', () => {
    const s = tmSummary(rows, 250, 'squat', 'lb');
    expect(s.startedAt).toEqual({ value: 240, month: 'Dec' });
    expect(s.changeSinceStart).toBe('+10 lb over 1 wave');
  });
});

describe('saving the week 3 AMRAP', () => {
  const save = () => saveTodaySession({
    existingSessionId: null, rows: { session: {}, accessories: [] }, userId: 'u',
    profile: { ...profile, current_cycle: 1 } as UserProfile,
    program, lift: 'squat', block: weeks[2], trainingMax: 240, unit: 'lb', top: { weight: 215, reps: 3 },
  });
  beforeEach(() => {
    db.changes = [];
    db.rpc.mockReset().mockResolvedValue({ data: {}, error: null });
  });

  it('raises the training max the first time', async () => {
    expect((await save()).tmUpdate).toMatchObject({ previousTm: 240, newTm: 250, applied: true });
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it('does not raise it again when the day is repeated', async () => {
    db.changes = [change({})];
    expect((await save()).tmUpdate).toBeNull();
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

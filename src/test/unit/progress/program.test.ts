import { describe, it, expect } from 'vitest';
import { getProgram } from '../../../lib/programs/registry';
import { changeLabel, tmBars, tmSummary, waveRows } from '../../../lib/progress/program';
import { parseRoute, routeToPath } from '../../../lib/routes';
import type { TrainingMaxChange } from '../../../lib/supabase';
import type { WeekBlock } from '../../../lib/programs/types';

const program = getProgram('five_three_one');
const PLATES = [45, 35, 25, 10, 5, 2.5];
const weeks: WeekBlock[] = (['accumulation', 'intensification', 'realization', 'deload'] as const).map((phase, i) => ({
  phase, weekIndex: i, cycleIndex: 0, startDate: new Date(2026, 10, 2 + i * 7), endDate: new Date(2026, 10, 8 + i * 7),
}));

const change = (over: Partial<TrainingMaxChange>): TrainingMaxChange => ({
  id: 'x', user_id: 'u', lift: 'squat', old_tm: null, new_tm: 210, reason: 'start', amrap_weight: null, amrap_reps: null,
  e1rm: null, explanation: null, cycle_index: null, created_at: '2026-08-01T12:00:00Z', ...over,
});
const history = [
  change({}),
  change({ old_tm: 210, new_tm: 220, reason: 'increase', cycle_index: 0, amrap_weight: 180, amrap_reps: 6, created_at: '2026-09-01T12:00:00Z' }),
  change({ old_tm: 220, new_tm: 230, reason: 'increase', cycle_index: 1, amrap_weight: 195, amrap_reps: 5, created_at: '2026-10-01T12:00:00Z' }),
  change({ old_tm: 230, new_tm: 240, reason: 'increase', cycle_index: 2, amrap_weight: 205, amrap_reps: 5, created_at: '2026-11-01T12:00:00Z' }),
];

describe('this wave', () => {
  it('lists the four weeks with loads, done and current', () => {
    const rows = waveRows({ program, weeks, current: weeks[1], lift: 'squat', trainingMax: 240, unit: 'lb', plates: PLATES });
    expect(rows.map(r => [r.label, r.scheme, r.top, r.backoff, r.state])).toEqual([
      ['Accumulation', '5 @ 75%', '180 × 5', 'Back-offs 160 × 5', 'done'],
      ['Intensification', '3 @ 85%', '205 × 3', 'Back-offs 185 × 3', 'current'],
      ['Realization', 'AMRAP @ 90%', '215 × 3+', 'Back-offs 180 × 3', 'upcoming'],
      ['Deload', '3 @ 65%', '155 × 3', 'Back-offs 145 × 3', 'upcoming'],
    ]);
  });
});

describe('this wave after logging', () => {
  it('checks off the current week and keeps it marked as this week', () => {
    const rows = waveRows({ program, weeks, current: weeks[2], lift: 'squat', trainingMax: 240, unit: 'lb', plates: PLATES, currentLogged: true });
    expect(rows.map(r => r.state)).toEqual(['done', 'done', 'done', 'upcoming']);
    expect(rows.map(r => r.thisWeek)).toEqual([false, false, true, false]);
  });
});

describe('training max history', () => {
  it('summarizes start, change since start and the last change', () => {
    const s = tmSummary(history, 240, 'squat', 'lb');
    expect(s.startedAt).toEqual({ value: 210, month: 'Aug' });
    expect(s.changeSinceStart).toBe('+30 lb over 3 waves');
    expect(s.lastChange).toBe('+10 lb · after 205 × 5 AMRAP');
    expect(s.history[0]).toEqual({ title: 'Nov · 240 lb', detail: '+10 · fixed increment' });
    expect(s.history[3]).toEqual({ title: 'Aug · 210 lb', detail: 'Starting training max' });
  });

  it('labels each kind of change', () => {
    expect(changeLabel(change({ old_tm: 240, new_tm: 252, reason: 'increase' }), 'squat', 'lb')).toBe('+12 · from your AMRAP');
    expect(changeLabel(change({ old_tm: 240, new_tm: 240, reason: 'hold' }), 'squat', 'lb')).toBe('Held · missed the AMRAP minimum');
    expect(changeLabel(change({ old_tm: 240, new_tm: 227.5, reason: 'decrease' }), 'squat', 'lb')).toBe('−12.5 · dropped 5%');
  });

  it('charts one bar per wave plus a dashed next-wave bar', () => {
    expect(tmBars({ rows: history, current: 240, next: 250, now: new Date('2026-11-15T12:00:00Z') })).toEqual([
      { label: 'Sep', value: 210 }, { label: 'Oct', value: 220 }, { label: 'Nov', value: 230 }, { label: 'Nov', value: 240 },
      { label: 'Next', value: 250, next: true },
    ]);
  });

  it('counts the bump once after the AMRAP, ignoring a stale start row', () => {
    const start = change({ new_tm: 250, created_at: '2026-11-27T22:00:00Z' });
    const amrap = change({ old_tm: 240, new_tm: 250, reason: 'increase', cycle_index: 0, created_at: '2026-12-22T14:00:00Z' });
    expect(tmBars({ rows: [start, amrap], current: 240, next: 250, closing: amrap })).toEqual([
      { label: 'Dec', value: 240 }, { label: 'Next', value: 250, next: true },
    ]);
    expect(tmSummary([start, amrap], 240, 'squat', 'lb').startedAt).toEqual({ value: 240, month: 'Nov' });
  });
});

describe('hand edits and repeats', () => {
  const start = change({ new_tm: 200, created_at: '2026-09-01T12:00:00Z' });
  const edit = (old_tm: number, new_tm: number, month: string) => change({ old_tm, new_tm, reason: 'manual', created_at: `2026-${month}-01T12:00:00Z` });

  it('keeps earlier edits as bars when no AMRAP has ever counted (Juggernaut)', () => {
    const rows = [start, edit(200, 220, '10'), edit(220, 240, '11')];
    expect(tmBars({ rows, current: 240, next: null, now: new Date('2026-12-15T12:00:00Z') }).map(b => [b.label, b.value]))
      .toEqual([['Sep', 200], ['Oct', 220], ['Dec', 240]]);
  });

  it('starts from the start row when recorded edits lead on from it', () => {
    const amrap = change({ old_tm: 240, new_tm: 250, reason: 'increase', cycle_index: 0, created_at: '2026-12-01T12:00:00Z' });
    const rows = [start, edit(200, 240, '10'), amrap];
    expect(tmSummary(rows, 250, 'squat', 'lb').startedAt).toEqual({ value: 200, month: 'Sep' });
    expect(tmBars({ rows, current: 250, next: null }).map(b => b.value)).toEqual([200, 240, 250]);
  });

  it('counts a wave recorded twice once, but not waves either side of a restart', () => {
    const first = change({ old_tm: 240, new_tm: 250, reason: 'increase', cycle_index: 0, created_at: '2026-11-01T12:00:00Z' });
    const again = change({ old_tm: 250, new_tm: 250, reason: 'hold', cycle_index: 0, created_at: '2026-11-03T12:00:00Z' });
    expect(tmSummary([first, again], 250, 'squat', 'lb').changeSinceStart).toContain('over 1 wave');
    expect(tmSummary([first, again], 250, 'squat', 'lb', '2026-11-02T00:00:00Z').changeSinceStart).toContain('over 2 waves');
  });
});

describe('progress routes', () => {
  it('carries the lift and the training max sheet', () => {
    expect(parseRoute('/progress/program', '?lift=bench&sheet=tm')).toEqual({ tab: 'progress', sub: 'program', lift: 'bench', sheet: 'tm' });
    expect(routeToPath({ tab: 'progress', sub: 'program', lift: 'bench', sheet: 'tm' })).toBe('/progress/program?lift=bench&sheet=tm');
    expect(routeToPath({ tab: 'progress', sub: 'log' })).toBe('/progress/log');
  });
});

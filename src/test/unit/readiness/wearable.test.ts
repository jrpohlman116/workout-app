import { describe, it, expect } from 'vitest';
import { hrvLow, isHardRun, wearableReadings, wearableSignals, withWearable, type WearableDay } from '../../../lib/readiness/wearable';
import { reasonRows } from '../../../lib/readiness/display';
import { BANDS } from '../../../lib/readiness/score';
import type { Readiness } from '../../../lib/readiness/types';

const green: Readiness = { state: 'green', score: 80, source: 'training', signals: [], reason: 'On target.', learning: false };
const day = (over: Partial<WearableDay> = {}): WearableDay => ({
  date: '2026-11-27', hrvMs: 55, hrvBaselineMs: 55, sleepMinutes: 460, sleepBaselineMinutes: 450, runs: [], ...over,
});
const run = (minutes: number, avgHr?: number) => ({ startedAt: '2026-11-26T07:00:00Z', minutes, avgHr });

describe('wearable thresholds', () => {
  it('HRV 10% or more below baseline is low', () => {
    expect(hrvLow(day({ hrvMs: 49.5 }))).toBe(true);
    expect(hrvLow(day({ hrvMs: 50 }))).toBe(false);
    expect(hrvLow(day({ hrvMs: null }))).toBe(false);
  });

  it('a hard run is average HR above 160 or 60+ minutes', () => {
    expect(isHardRun(run(40, 168))).toBe(true);
    expect(isHardRun(run(60, 140))).toBe(true);
    expect(isHardRun(run(45, 160))).toBe(false);
  });

  it('names the signals in plain words', () => {
    expect(wearableSignals(day({ hrvMs: 48, runs: [run(50, 168)] })).map(s => s.text)).toEqual([
      'HRV 13% below your baseline (48 ms)',
      'Hard run in the last 24 hours: 50 min · average HR 168',
    ]);
  });

  it('splits each signal into a sheet row naming its source', () => {
    const rows = wearableSignals(day({
      hrvMs: 48, hrvProvider: 'oura',
      runs: [{ ...run(50, 168), distanceKm: 8.2, provider: 'strava' as const }],
    })).map(({ label, detail, value }) => ({ label, detail, value }));
    expect(rows).toEqual([
      { label: 'HRV', detail: '13% below your 7-day baseline (55 ms) · Oura', value: '48 ms' },
      { label: 'Run in the last 24 hours', detail: 'Average HR 168 · Strava', value: '8 km, hard' },
    ]);
  });

  it('reads every value on a good day, not only the ones that count', () => {
    const readings = wearableReadings(day({
      hrvMs: 56, hrvProvider: 'oura', sleepMinutes: 460, sleepProvider: 'oura',
      runs: [{ ...run(30, 140), distanceKm: 5, provider: 'strava' as const }],
    }));
    expect(readings).toEqual([
      { kind: 'hrv', label: 'HRV', detail: 'At your 7-day baseline (55 ms) · Oura', value: '56 ms', counts: false },
      { kind: 'sleep', label: 'Sleep', detail: 'About your usual 7h 30m · Oura', value: '7h 40m', counts: false },
      { kind: 'run', label: 'Run in the last 24 hours', detail: 'Average HR 140 · Strava', value: '5 km', counts: false },
    ]);
  });

  it('marks the readings that pushed the state down; sleep never does', () => {
    const readings = wearableReadings(day({ hrvMs: 48, sleepMinutes: 370, runs: [run(20, 130), run(70)] }));
    expect(readings.map(r => [r.kind, r.counts, r.detail])).toEqual([
      ['hrv', true, '13% below your 7-day baseline (55 ms)'],
      ['sleep', false, 'Below your usual 7h 30m'],
      ['run', true, '70 min'],
    ]);
  });

  it('leaves out values the wearable did not send', () => {
    expect(wearableReadings(day({ hrvMs: null, sleepMinutes: null }))).toEqual([]);
  });

  it('stores the readings with the reading', () => {
    expect(withWearable({ training: green, day: day(), trainingScore: 80 }).readings?.map(r => r.kind)).toEqual(['hrv', 'sleep']);
  });

  it('falls back to minutes when a run has no distance or heart rate', () => {
    const [row] = wearableSignals(day({ runs: [run(70)] }));
    expect(row).toMatchObject({ detail: '70 min', value: '70 min, hard' });
  });
});

describe('readiness with a wearable', () => {
  it('Green when HRV, sleep and runs are fine, with a reason that names them', () => {
    const r = withWearable({ training: green, day: day({ runs: [run(30, 140)] }), trainingScore: 80 });
    expect(r).toMatchObject({ state: 'green', source: 'wearable' });
    expect(r.reason).toBe('HRV at baseline · 7h 40m sleep · no hard run in 24 hours.');
  });

  it('Yellow on low HRV or a hard run, even when training is Green', () => {
    expect(withWearable({ training: green, day: day({ hrvMs: 48 }), trainingScore: 80 }).state).toBe('yellow');
    expect(withWearable({ training: green, day: day({ runs: [run(70)] }), trainingScore: 80 }).state).toBe('yellow');
  });

  it('Red after 2 Yellow days in a row', () => {
    expect(withWearable({ training: green, day: day({ hrvMs: 48 }), yesterday: 'yellow', trainingScore: 80 }).state).toBe('red');
  });

  it('the stricter of training and wearable wins', () => {
    const yellowTraining: Readiness = { ...green, state: 'yellow', signals: [{ kind: 'early_dropoff', lift: 'bench', text: 'x' }] };
    expect(withWearable({ training: yellowTraining, day: day(), trainingScore: 60 }).state).toBe('yellow');
  });

  it('the score lands in the state band', () => {
    for (const d of [day(), day({ hrvMs: 40 }), day({ runs: [run(90, 175)] })]) {
      for (const yesterday of [null, 'yellow'] as const) {
        const r = withWearable({ training: green, day: d, yesterday, trainingScore: 80 });
        const [lo, hi] = BANDS[r.state];
        expect(r.score).toBeGreaterThanOrEqual(lo);
        expect(r.score).toBeLessThanOrEqual(hi);
      }
    }
  });
});

describe('readiness sheet rows', () => {
  const inputs = { reason: 'r', learning: false, sessions: 6 };
  const hrvSignal = wearableSignals(day({ hrvMs: 48 }))[0];
  const training = { kind: 'missed_top_set' as const, lift: 'bench' as const, text: 'Bench top set: 2 of 3 reps', label: 'Bench top set', detail: 'Short of the target last session', value: '2 of 3 reps' };

  it('shows the wearable values, then the training signals, without repeating a wearable signal', () => {
    const rows = reasonRows({ ...inputs, signals: [hrvSignal, training], readings: wearableReadings(day({ hrvMs: 48 })) });
    expect(rows.map(r => r.label)).toEqual(['HRV', 'Sleep', 'Bench top set']);
  });

  it('gives a connected provider a row even when it has nothing to show', () => {
    const connected = (provider: 'oura' | 'strava', status: 'connected' | 'error' = 'connected') => ({ provider, status, last_synced_at: null });
    expect(reasonRows({ ...inputs, signals: [] }, [connected('strava'), connected('oura', 'error')]).map(r => [r.label, r.detail])).toEqual([
      ['Runs', 'None in the last 24 hours · Strava'],
      ['Oura', 'Couldn’t sync. Reconnect in More → Integrations'],
    ]);
    // A provider with readings needs no extra row.
    const withRun = wearableReadings(day({ hrvMs: null, sleepMinutes: null, runs: [run(30, 140)] }));
    expect(reasonRows({ ...inputs, signals: [], readings: withRun }, [connected('strava')]).map(r => r.label)).toEqual(['Run in the last 24 hours']);
    expect(reasonRows({ ...inputs, signals: [] }, [{ ...connected('oura'), status: 'disconnected' as const }])).toEqual([]);
  });

  it('falls back to the one-line text for readings stored before rows existed', () => {
    expect(reasonRows({ ...inputs, signals: [{ kind: 'hard_run', text: 'Hard run in the last 24 hours: 70 min' }] }))
      .toEqual([{ key: 'hard_run', label: 'Hard run in the last 24 hours: 70 min', detail: undefined, value: undefined }]);
  });
});

import { describe, it, expect } from 'vitest';
import { ouraNights, ouraSleepRange, runsSince, type OuraSleep } from '../../../../supabase/functions/_shared/windows';

const night = (day: string, hrv: number, minutes: number, type = 'long_sleep'): OuraSleep =>
  ({ day, type, average_hrv: hrv, total_sleep_duration: minutes * 60 });

describe('Oura sleep query', () => {
  it('asks past the date, since the API leaves out end_date itself', () => {
    expect(ouraSleepRange('2026-12-22')).toEqual({ start_date: '2026-12-14', end_date: '2026-12-23' });
  });

  it("reads the wake date's main sleep and a 7-day baseline, ignoring naps", () => {
    const data = [
      night('2026-12-14', 99, 600), // older than the baseline
      night('2026-12-15', 27, 550),
      night('2026-12-21', 25, 330),
      night('2026-12-22', 23, 311),
      night('2026-12-22', 9, 25, 'sleep'), // a nap
    ];
    expect(ouraNights(data, '2026-12-22')).toEqual({
      hrv_ms: 23, hrv_baseline_ms: 26, sleep_minutes: 311, sleep_baseline_minutes: 440,
    });
  });
});

describe('Strava run window', () => {
  it('starts exactly 24 hours before now', () => {
    // 6:18 a.m. Denver on Dec 22: a run at 6:21 a.m. on Dec 21 is inside, one 3 minutes later is not.
    const now = Date.parse('2026-12-22T13:18:00Z');
    expect(runsSince(now)).toBe(Date.parse('2026-12-21T13:18:00Z') / 1000);
    expect(runsSince(now + 4 * 60_000)).toBeGreaterThan(Date.parse('2026-12-21T13:21:32Z') / 1000);
  });
});

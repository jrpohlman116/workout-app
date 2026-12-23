// Which days and hours each provider is asked for. No imports, so the app's
// unit tests can load it.

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

const BASELINE_DAYS = 7;

/**
 * Oura's /sleep leaves out nights labelled with end_date itself (the night is
 * labelled by its wake date), so ask one day past `date`. The extra day at the
 * start covers the same edge there; `ouraNights` trims both.
 */
export const ouraSleepRange = (date: string) =>
  ({ start_date: addDays(date, -(BASELINE_DAYS + 1)), end_date: addDays(date, 1) });

export interface OuraSleep { day: string; type?: string; average_hrv?: number | null; total_sleep_duration?: number | null }

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** `date`'s main sleep, and the baseline from the 7 days before it. */
export function ouraNights(data: OuraSleep[], date: string) {
  const nights = data.filter(s => s.type === 'long_sleep');
  const today = nights.find(s => s.day === date);
  const from = addDays(date, -BASELINE_DAYS);
  const before = nights.filter(s => s.day >= from && s.day < date);
  return {
    hrv_ms: today?.average_hrv ?? null,
    hrv_baseline_ms: mean(before.map(s => s.average_hrv ?? 0).filter(Boolean)),
    sleep_minutes: today?.total_sleep_duration != null ? today.total_sleep_duration / 60 : null,
    sleep_baseline_minutes: mean(before.map(s => (s.total_sleep_duration ?? 0) / 60).filter(Boolean)),
  };
}

/** Strava's `after`: activities started in the 24 hours before `now`. */
export const runsSince = (now: number) => Math.floor(now / 1000) - 86400;

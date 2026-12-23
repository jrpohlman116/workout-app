import { supabase } from '../supabase';
import { localDate, toReadinessSession, type ReadinessSessionRow } from './fromSessions';
import { computeReadiness } from './state';
import { wearableReadings, withWearable } from './wearable';
import { isConnected, loadIntegrations, loadWearableDay, syncNow } from '../integrations';
import type { CheckIn, Readiness, ReadinessSession, ReadinessSource, ReadinessState } from './types';

const previousDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// Readiness is computed once a day, on first open, and stored in
// readiness_days (one row per user and date). Overrides and check-ins are
// logged on the same row so the thresholds can be tuned later.

/** Sessions read for a reading: enough for the 6-session normal on every lift. */
const SESSION_LIMIT = 24;

export interface ReadinessDay {
  user_id: string;
  date: string;
  score: number;
  state: ReadinessState;
  source: ReadinessSource;
  inputs: { signals: Readiness['signals']; readings?: Readiness['readings']; reason: string; note?: string; learning: boolean; sessions: number };
  overridden_to: ReadinessState | null;
  checkin: CheckIn | null;
}

export async function loadReadinessSessions(userId: string): Promise<ReadinessSession[]> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('completed_at, lift_type, phase, wave, program_id, main_sets_data, backoffs_capped, backoff_cap')
    .eq('user_id', userId)
    .eq('is_1rm_test', false)
    .order('completed_at', { ascending: false })
    .limit(SESSION_LIMIT);
  if (error) throw error;
  return (data as ReadinessSessionRow[])
    .map(toReadinessSession)
    .filter((s): s is ReadinessSession => s !== null)
    .reverse();
}

export function toReadinessDay(userId: string, date: string, r: Readiness, sessions: number, checkIn: CheckIn | null = null): ReadinessDay {
  return {
    user_id: userId,
    date,
    score: r.score,
    state: r.state,
    source: r.source,
    inputs: { signals: r.signals, readings: r.readings, reason: r.reason, note: r.note, learning: r.learning, sessions },
    overridden_to: null,
    checkin: checkIn,
  };
}

/**
 * Today's reading: the stored row when there is one, otherwise computed from
 * recent sessions and stored. Two tabs opening at once both compute the same
 * value; the second insert is ignored.
 *
 * A stored day is returned at once. Wearable values still missing from it are
 * fetched in the background and passed to `onLateReadings`, so a slow or
 * failing sync never hides today's state.
 */
export async function getTodayReadiness(
  userId: string,
  now: Date = new Date(),
  onLateReadings?: (day: ReadinessDay) => void,
): Promise<ReadinessDay> {
  const date = localDate(now);
  const { data: existing, error } = await supabase
    .from('readiness_days')
    .select('*')
    .eq('user_id', userId)
    .eq('date', date)
    .maybeSingle();
  if (error) throw error;
  if (existing) {
    const stored = existing as ReadinessDay;
    // withLateReadings handles its own errors and returns `stored` unchanged.
    void withLateReadings(stored).then(late => { if (late !== stored) onLateReadings?.(late); });
    return stored;
  }

  const sessions = await loadReadinessSessions(userId);
  let reading = computeReadiness({ sessions, today: date });

  // With a wearable connected, HRV, sleep and runs join the training signals.
  // The first open of the day asks for a sync, so an early open doesn't wait
  // for the scheduled one.
  try {
    if (isConnected(await loadIntegrations(userId))) {
      await syncNow(date).catch(error => console.warn('Wearable sync failed:', error));
      const wearable = await loadWearableDay(userId, date);
      if (wearable) {
        const { data: yesterday } = await supabase
          .from('readiness_days').select('state').eq('user_id', userId).eq('date', previousDate(date)).maybeSingle();
        reading = withWearable({ training: reading, day: wearable, yesterday: yesterday?.state ?? null, trainingScore: reading.score });
      }
    }
  } catch (error) {
    // Wearable data is extra; training-only readiness still stands.
    console.warn('Wearable readiness unavailable:', error);
  }

  const day = toReadinessDay(userId, date, reading, sessions.length);
  const { error: insertError } = await supabase
    .from('readiness_days')
    .upsert(day, { onConflict: 'user_id,date', ignoreDuplicates: true });
  if (insertError) throw insertError;
  return day;
}

/** How long to wait before asking Oura again for a night it didn't have. */
const RESYNC_AFTER_MS = 10 * 60 * 1000;
const READING_ORDER = ['hrv', 'sleep', 'run'];
/** When each day last asked, since a failing sync never moves last_synced_at. */
const lastAsked = new Map<string, number>();

/**
 * The day's state is fixed on the first open. When a wearable hadn't synced by
 * then (or the row predates readings), attach its values once they're in, so
 * the sheet can show them. The state and score stay as they were.
 */
async function withLateReadings(day: ReadinessDay): Promise<ReadinessDay> {
  const stored = day.inputs.readings ?? [];
  const hasNight = stored.some(r => r.kind === 'hrv' || r.kind === 'sleep');
  if (hasNight) return day;
  try {
    const integrations = await loadIntegrations(day.user_id);
    if (!isConnected(integrations)) return day;
    // Strava's run alone mustn't stop us looking for Oura's night. A day with
    // no run is normal, so only Oura counts as missing.
    const oura = integrations.find(i => i.provider === 'oura' && i.status !== 'disconnected');
    if (stored.length && !oura) return day;

    let wearable = await loadWearableDay(day.user_id, day.date);
    const nightMissing = oura && wearable && wearable.hrvMs == null && wearable.sleepMinutes == null;
    const key = `${day.user_id} ${day.date}`;
    const lastTry = Math.max(lastAsked.get(key) ?? 0, oura?.last_synced_at ? Date.parse(oura.last_synced_at) : 0);
    const due = Date.now() - lastTry > RESYNC_AFTER_MS;
    // A sync fetches today's data, so it's only asked for on the day itself.
    if (day.date === localDate() && (!wearable || (nightMissing && due))) {
      lastAsked.set(key, Date.now());
      await syncNow(day.date).catch(error => console.warn('Wearable sync failed:', error));
      wearable = await loadWearableDay(day.user_id, day.date);
    }

    const added = (wearable ? wearableReadings(wearable) : []).filter(r => !stored.some(s => s.kind === r.kind));
    if (!added.length) return day;
    const readings = [...stored, ...added].sort((a, b) => READING_ORDER.indexOf(a.kind) - READING_ORDER.indexOf(b.kind));
    const inputs = { ...day.inputs, readings };
    const { error } = await supabase.from('readiness_days').update({ inputs }).eq('user_id', day.user_id).eq('date', day.date);
    if (error) console.warn('Failed to save wearable readings:', error);
    return { ...day, inputs };
  } catch (error) {
    console.warn('Wearable readings unavailable:', error);
    return day;
  }
}

/** Records the optional check-in and the state it leads to ("Rough" lowers it one step). */
export async function saveCheckIn(userId: string, checkIn: CheckIn, now: Date = new Date()): Promise<ReadinessDay> {
  const date = localDate(now);
  const sessions = await loadReadinessSessions(userId);
  const day = toReadinessDay(userId, date, computeReadiness({ sessions, today: date, checkIn }), sessions.length, checkIn);
  const { error } = await supabase.from('readiness_days').upsert(day, { onConflict: 'user_id,date' });
  if (error) throw error;
  return day;
}

/**
 * Records the state the lifter chose to train at today, or null to go back to
 * the suggestion. Logged so the thresholds can be tuned.
 */
export async function saveOverride(userId: string, overriddenTo: ReadinessState | null, now: Date = new Date()): Promise<void> {
  const { error } = await supabase
    .from('readiness_days')
    .update({ overridden_to: overriddenTo })
    .eq('user_id', userId)
    .eq('date', localDate(now));
  if (error) throw error;
}

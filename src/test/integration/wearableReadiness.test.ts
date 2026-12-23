import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { getTodayReadiness, type ReadinessDay } from '../../lib/readiness/store';
import { localDate } from '../../lib/readiness/fromSessions';
import { createTestProfile, createTestUser, generateTestEmail, signOutTestUser, waitForAuth } from './testHelpers';

// Oura and Strava rows are written by the Edge Functions with the service
// role; here the test stands in for them.
const service = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const today = localDate();
let userId: string;

beforeEach(async () => {
  userId = (await createTestUser(generateTestEmail(), 'TestPassword123!')).user!.id;
  await waitForAuth();
  await createTestProfile(userId);
});

afterEach(async () => {
  await service.auth.admin.deleteUser(userId);
  await signOutTestUser();
});

const must = async (result: PromiseLike<{ error: unknown }>) => expect((await result).error).toBeNull();

const connect = (lastSynced: Date | null) => must(service.from('user_integrations').insert({
  user_id: userId, provider: 'oura', status: 'connected', last_synced_at: lastSynced?.toISOString() ?? null,
}));

const night = () => must(service.from('wearable_days').upsert({
  user_id: userId, date: today, provider: 'oura',
  hrv_ms: 20, hrv_baseline_ms: 30, sleep_minutes: 311, sleep_baseline_minutes: 420,
}));

const stored = async () =>
  (await supabase.from('readiness_days').select('*').eq('user_id', userId).eq('date', today).single()).data as ReadinessDay;

describe('wearable readiness against the database', () => {
  it("turns the day yellow on low HRV that's there at first open", async () => {
    await connect(new Date());
    await night();

    const day = await getTodayReadiness(userId);

    expect(day.state).toBe('yellow');
    expect((await stored()).inputs.readings?.map(r => r.kind)).toEqual(['hrv', 'sleep']);
  });

  it('adds a night that arrives later, without changing the state', async () => {
    await connect(new Date());
    const first = await getTodayReadiness(userId);
    expect(first.inputs.readings).toBeUndefined();

    await night();
    const late = await new Promise<ReadinessDay>(resolve => { void getTodayReadiness(userId, new Date(), resolve); });

    expect(late.inputs.readings?.map(r => r.kind)).toEqual(['hrv', 'sleep']);
    const saved = await stored();
    expect(saved.state).toBe(first.state);
    expect(saved.inputs.readings).toHaveLength(2);
  });
});

describe('integration tables', () => {
  it("keeps tokens from the lifter and doesn't let them write wearable data", async () => {
    await must(service.from('integration_tokens').insert({ user_id: userId, provider: 'oura', access_token: 'secret' }));

    const tokens = await supabase.from('integration_tokens').select('*');
    expect(tokens.data ?? []).toHaveLength(0);

    const write = await supabase.from('wearable_days').insert({ user_id: userId, date: today, provider: 'oura', hrv_ms: 99 });
    expect(write.error).not.toBeNull();
  });
});

describe('integrations-sync function', () => {
  const call = (token: string) => fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/integrations-sync`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ date: today }),
  });

  it('refuses a caller who is not signed in', async () => {
    expect((await call(import.meta.env.VITE_SUPABASE_ANON_KEY)).status).toBe(401);
  });

  it('syncs nothing for a lifter with no wearable', async () => {
    const { data } = await supabase.auth.getSession();
    const res = await call(data.session!.access_token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ synced: 0 });
  });
});

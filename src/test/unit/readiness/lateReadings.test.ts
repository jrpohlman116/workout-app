import { describe, it, expect, vi, beforeEach } from 'vitest';

const loadIntegrations = vi.fn();
const loadWearableDay = vi.fn();
const syncNow = vi.fn(async () => {});
const update = vi.fn();
let row: Record<string, unknown>;

vi.mock('../../../lib/integrations', () => ({
  loadIntegrations, loadWearableDay, syncNow, isConnected: (l: unknown[]) => l.length > 0,
}));
vi.mock('../../../lib/supabase', () => {
  const query = () => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: row, error: null }),
      update: (values: unknown) => { update(values); return q; },
      then: (done: (r: { error: null }) => unknown) => done({ error: null }),
    };
    return q;
  };
  return { supabase: { from: query } };
});

const { getTodayReadiness } = await import('../../../lib/readiness/store');

const run = { kind: 'run', label: 'Run', detail: '', value: '4 km', counts: false };
const night = { date: '2026-12-22', hrvMs: 23, hrvBaselineMs: 24, sleepMinutes: 311, sleepBaselineMinutes: 420, runs: [] };
const oura = (lastSynced: string | null) => ({ provider: 'oura', status: 'connected', last_synced_at: lastSynced });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 12, 0) });
  row = { user_id: 'u', date: '2026-12-22', state: 'green', score: 77, inputs: { signals: [], readings: [run] } };
});

describe('wearable data that arrives after the first open', () => {
  it("syncs again for Oura's night when only Strava's run was stored", async () => {
    loadIntegrations.mockResolvedValue([oura(null)]);
    loadWearableDay.mockResolvedValueOnce({ ...night, hrvMs: null, sleepMinutes: null }).mockResolvedValueOnce(night);

    const day = await getTodayReadiness('u');

    expect(syncNow).toHaveBeenCalledWith('2026-12-22');
    expect(day.inputs.readings?.map(r => r.kind)).toEqual(['hrv', 'sleep', 'run']);
    expect(day.state).toBe('green');
    expect(update).toHaveBeenCalledOnce();
  });

  it("doesn't ask again straight after a sync", async () => {
    loadIntegrations.mockResolvedValue([oura(new Date().toISOString())]);
    loadWearableDay.mockResolvedValue({ ...night, hrvMs: null, sleepMinutes: null });
    await getTodayReadiness('u');
    expect(syncNow).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('leaves a day alone once it has the night', async () => {
    row = { ...row, inputs: { signals: [], readings: [{ ...run, kind: 'sleep' }] } };
    await getTodayReadiness('u');
    expect(loadIntegrations).not.toHaveBeenCalled();
  });
});

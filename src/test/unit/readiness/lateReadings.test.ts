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

/** The stored day, then whatever arrives from the background. */
async function open(user = 'u') {
  row = { ...row, user_id: user };
  const late = vi.fn();
  const day = await getTodayReadiness(user, new Date(), late);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  return { day, late };
}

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

    const { day, late } = await open();

    expect(day.inputs.readings?.map(r => r.kind)).toEqual(['run']);
    expect(syncNow).toHaveBeenCalledWith('2026-12-22');
    const updated = late.mock.calls[0][0];
    expect(updated.inputs.readings.map((r: { kind: string }) => r.kind)).toEqual(['hrv', 'sleep', 'run']);
    expect(updated.state).toBe('green');
    expect(update).toHaveBeenCalledOnce();
  });

  it('returns a stored red day without waiting for a sync that never finishes', async () => {
    row = { ...row, state: 'red' };
    loadIntegrations.mockResolvedValue([oura(null)]);
    loadWearableDay.mockResolvedValue(null);
    syncNow.mockImplementationOnce(() => new Promise<void>(() => {}));
    const { day, late } = await open('stuck');
    expect(day.state).toBe('red');
    expect(late).not.toHaveBeenCalled();
  });

  it("doesn't retry on every open when the sync keeps failing", async () => {
    loadIntegrations.mockResolvedValue([oura(null)]);
    loadWearableDay.mockResolvedValue({ ...night, hrvMs: null, sleepMinutes: null });
    syncNow.mockRejectedValue(new Error('down'));
    await open('failing');
    await open('failing');
    expect(syncNow).toHaveBeenCalledOnce();
    syncNow.mockResolvedValue(undefined);
  });

  it("doesn't ask again straight after a sync", async () => {
    loadIntegrations.mockResolvedValue([oura(new Date().toISOString())]);
    loadWearableDay.mockResolvedValue({ ...night, hrvMs: null, sleepMinutes: null });
    await open('other');
    expect(syncNow).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('leaves a day alone once it has the night', async () => {
    row = { ...row, inputs: { signals: [], readings: [{ ...run, kind: 'sleep' }] } };
    await open('other');
    expect(loadIntegrations).not.toHaveBeenCalled();
  });
});

import type { Integration } from '../integrations';
import type { ReadinessDay } from './store';
import type { SignalKind } from './types';

const WEARABLE_SIGNALS: SignalKind[] = ['hrv_low', 'hard_run'];

export interface ReasonRow {
  key: string;
  label: string;
  detail?: string;
  value?: string;
}

/**
 * A row for each connected provider that has nothing to show today, so a
 * connected wearable never looks like a missing one.
 */
function providerRows(inputs: ReadinessDay['inputs'], integrations: Integration[]): ReasonRow[] {
  const kinds = new Set((inputs.readings ?? []).map(r => r.kind));
  const rows: ReasonRow[] = [];
  for (const i of integrations) {
    if (i.status === 'disconnected') continue;
    const name = i.provider === 'oura' ? 'Oura' : 'Strava';
    if (i.status === 'error') {
      rows.push({ key: `${i.provider}-error`, label: name, detail: 'Couldn’t sync. Reconnect in More → Integrations' });
    } else if (i.provider === 'oura' && !kinds.has('hrv') && !kinds.has('sleep')) {
      rows.push({ key: 'oura-empty', label: 'Sleep and HRV', detail: 'Last night hasn’t synced yet · Oura' });
    } else if (i.provider === 'strava' && !kinds.has('run')) {
      rows.push({ key: 'strava-empty', label: 'Runs', detail: 'None in the last 24 hours · Strava' });
    }
  }
  return rows;
}

/**
 * The sheet's rows: every wearable value (HRV, sleep, runs), a row for each
 * connected provider with nothing to show, then the training signals. Signals
 * stored before label/detail existed show their one line of text.
 */
export function reasonRows(inputs: ReadinessDay['inputs'], integrations: Integration[] = []): ReasonRow[] {
  const readings = inputs.readings ?? [];
  // A wearable signal repeats its reading, so it's left out when readings exist.
  const signals = readings.length ? inputs.signals.filter(s => !WEARABLE_SIGNALS.includes(s.kind)) : inputs.signals;
  return [
    ...readings.map(r => ({ key: r.kind, label: r.label, detail: r.detail, value: r.value })),
    ...providerRows(inputs, integrations),
    ...signals.map(s => ({ key: s.kind + (s.lift ?? ''), label: s.label ?? s.text, detail: s.detail, value: s.value })),
  ];
}

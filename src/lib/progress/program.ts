import { fixedIncrement } from '../programs/fiveThreeOne/engine';
import type { LiftId, ProgramDefinition, ProgramState, Unit, WeekBlock } from '../programs/types';
import type { TrainingMaxChange } from '../supabase';
import { closesWave } from '../programs/tmTiming';

// Data for the Progress → Program tab and the training max sheet (proposal
// #11). Pure: the tab renders these.

export interface WaveRow {
  phase: WeekBlock['phase'];
  label: string;
  /** "5 @ 75%", "AMRAP @ 90%" */
  scheme: string;
  /** "180 × 5", "215 × 3+" */
  top: string;
  /** "Back-offs 160 × 5" */
  backoff: string | null;
  state: 'done' | 'current' | 'upcoming';
  /** The week the lifter is in, done or not. */
  thisWeek: boolean;
}

const pct = (p?: number) => (p == null ? '' : ` @ ${Math.round(p * 1000) / 10}%`);

/** The four weeks of the wave a block belongs to, with this lift's loads. */
export function waveRows(args: {
  program: ProgramDefinition;
  weeks: WeekBlock[];
  current: WeekBlock;
  lift: LiftId;
  trainingMax: number;
  unit: Unit;
  plates?: readonly number[];
  state?: ProgramState;
  /** This lift's session for the current week is logged. */
  currentLogged?: boolean;
}): WaveRow[] {
  const { program, weeks, current, lift, trainingMax, unit, plates, state, currentLogged } = args;
  const wave = weeks.filter(w => w.cycleIndex === current.cycleIndex && w.phase !== 'peaking' && w.phase !== 'meet_week');
  const currentPos = wave.findIndex(w => w.weekIndex === current.weekIndex);
  return wave.map((block, i) => {
    const groups = program.prescribe({ block, lift, trainingMax, unit, plates, state }).groups;
    const top = groups.find(g => g.kind === 'top');
    const back = groups.find(g => g.kind === 'backoff');
    return {
      phase: block.phase,
      label: program.weekLabel(block),
      scheme: top ? `${top.isAmrap ? 'AMRAP' : `${top.sets > 1 ? `${top.sets} × ` : ''}${top.reps}`}${pct(top.pct)}` : '',
      top: top ? `${top.weight} × ${top.reps}${top.isAmrap ? '+' : ''}` : '—',
      backoff: back ? `Back-offs ${back.weight} × ${back.reps}` : null,
      state: currentPos < 0 ? 'upcoming' : i < currentPos ? 'done' : i === currentPos ? (currentLogged ? 'done' : 'current') : 'upcoming',
      thisWeek: i === currentPos,
    };
  });
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthOf = (iso: string) => MONTH[new Date(iso).getMonth()];

/** One line on what a change was: "+10 · fixed increment", "Start", "Held". */
export function changeLabel(c: TrainingMaxChange, lift: LiftId, unit: Unit): string {
  const delta = c.old_tm != null ? Math.round((c.new_tm - c.old_tm) * 100) / 100 : 0;
  const signed = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}`;
  switch (c.reason) {
    case 'start': return 'Starting training max';
    case 'hold': return 'Held · missed the AMRAP minimum';
    case 'decrease': return `${signed} · dropped 5%`;
    case 'manual': return `${signed} · edited`;
    case 'reset': return `${signed} · reset`;
    case 'increase':
      return delta === fixedIncrement(lift, unit) ? `${signed} · fixed increment` : `${signed} · from your AMRAP`;
  }
}

export interface TmSummary {
  current: number;
  startedAt: { value: number; month: string } | null;
  /** "+30 lb over 3 waves" */
  changeSinceStart: string | null;
  /** "+10 lb · after 205 × 5 AMRAP" */
  lastChange: string | null;
  /** Newest first. */
  history: { title: string; detail: string }[];
}

/**
 * Oldest first, with one AMRAP change per wave: a repeat recorded before the
 * app blocked it is left out. A restart numbers waves from 0 again, so the
 * same number on the other side of it is a different wave.
 */
function onePerWave(rows: TrainingMaxChange[], restartedAt?: string | null): TrainingMaxChange[] {
  const since = restartedAt ? Date.parse(restartedAt) : 0;
  let lastWave: string | null = null;
  return [...rows]
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .filter(r => {
      if (!closesWave(r)) return true;
      const wave = `${Date.parse(r.created_at) >= since}:${r.cycle_index}`;
      const repeat = wave === lastWave;
      lastWave = wave;
      return !repeat;
    });
}

export function tmSummary(rows: TrainingMaxChange[], current: number, lift: LiftId, unit: Unit, restartedAt?: string | null): TmSummary {
  const sorted = onePerWave(rows, restartedAt);
  const first = sorted[0];
  // A start row the next change doesn't follow on from predates an edit that
  // was never recorded, so that change's old max is where the lifter started.
  const stale = first?.reason === 'start' && sorted[1]?.old_tm != null && Number(sorted[1].old_tm) !== Number(first.new_tm);
  const startValue = stale ? sorted[1].old_tm : first?.new_tm;
  const waves = sorted.filter(closesWave).length;
  const last = [...sorted].reverse().find(r => r.reason !== 'start');
  const since = first ? Math.round((current - Number(startValue)) * 100) / 100 : 0;
  const lastDelta = last && last.old_tm != null ? Math.round((last.new_tm - last.old_tm) * 100) / 100 : 0;
  return {
    current,
    startedAt: first ? { value: Number(startValue), month: monthOf(first.created_at) } : null,
    changeSinceStart: first
      ? `${since > 0 ? '+' : since < 0 ? '−' : ''}${Math.abs(since)} ${unit}${waves ? ` over ${waves} ${waves === 1 ? 'wave' : 'waves'}` : ''}`
      : null,
    lastChange: last
      ? `${lastDelta > 0 ? '+' : lastDelta < 0 ? '−' : ''}${Math.abs(lastDelta)} ${unit}${last.amrap_weight ? ` · after ${last.amrap_weight} × ${last.amrap_reps} AMRAP` : ''}`
      : null,
    history: [...sorted].reverse().map(r => ({ title: `${monthOf(r.created_at)} · ${r.new_tm} ${unit}`, detail: changeLabel(r, lift, unit) })),
  };
}

/**
 * Bars for the history chart: what each finished wave ran on, any earlier hand
 * edits, the current max, then the dashed next wave.
 */
export function tmBars(args: {
  rows: TrainingMaxChange[];
  /** The training max the current wave runs on. */
  current: number;
  next: number | null;
  /** The change that closed the current wave, once its AMRAP is logged. */
  closing?: TrainingMaxChange | null;
  restartedAt?: string | null;
  now?: Date;
}): { label: string; value: number; next?: boolean }[] {
  const { rows, current, next, closing, restartedAt, now = new Date() } = args;
  const sorted = onePerWave(rows, restartedAt);
  const past = sorted.flatMap((r, i) => {
    if (closing && Date.parse(r.created_at) >= Date.parse(closing.created_at)) return [];
    const label = monthOf(r.created_at);
    if (closesWave(r)) return r.old_tm != null ? [{ label, value: Number(r.old_tm) }] : [];
    // A start or hand edit gets its own bar only if a later hand edit replaced
    // it. Otherwise it is the next wave's bar, the current one, or stale.
    const following = sorted[i + 1];
    const replaced = !!following && !closesWave(following) && Number(following.old_tm) === Number(r.new_tm);
    return replaced ? [{ label, value: Number(r.new_tm) }] : [];
  });
  const bars: { label: string; value: number; next?: boolean }[] = past.slice(-4);
  bars.push({ label: monthOf(closing?.created_at ?? now.toISOString()), value: current });
  if (next != null) bars.push({ label: 'Next', value: next, next: true });
  return bars;
}

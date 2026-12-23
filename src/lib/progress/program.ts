import { fixedIncrement } from '../programs/fiveThreeOne/engine';
import { indexFromCycleWeek } from '../programs/position';
import { amrapChangeFor, isAmrapChange } from '../programs/waveTm';
import type { LiftId, ProgramDefinition, ProgramState, Unit, WeekBlock } from '../programs/types';
import type { TrainingMaxChange } from '../supabase';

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
  /** weekIndex of each week this lift has a logged session for. */
  logged?: Set<number>;
}): WaveRow[] {
  const { program, weeks, current, lift, trainingMax, unit, plates, state, logged } = args;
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
      state: logged?.has(block.weekIndex) || i < currentPos ? 'done' : i === currentPos ? 'current' : 'upcoming',
    };
  });
}

/**
 * Which schedule weeks have a logged session. Sessions are stamped with the
 * profile's cycle and week, so they are placed relative to where it is now.
 */
export function loggedWeeks(
  sessions: { cycle: number; week: number }[],
  position: { cycle: number; week: number },
  currentWeekIndex: number,
): Set<number> {
  const now = indexFromCycleWeek(position.cycle, position.week);
  return new Set(sessions.map(s => currentWeekIndex + indexFromCycleWeek(s.cycle, s.week) - now));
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

export function tmSummary(rows: TrainingMaxChange[], current: number, lift: LiftId, unit: Unit): TmSummary {
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const first = sorted[0];
  // The first wave's own "from" value beats the starting row, which can be out
  // of date: the max may have been edited before any wave ran.
  const firstWave = sorted.find(r => isAmrapChange(r) && r.old_tm != null);
  const start = first && firstWave && Number(firstWave.old_tm) !== Number(first.new_tm)
    ? { value: Number(firstWave.old_tm), month: monthOf(firstWave.created_at) }
    : first ? { value: Number(first.new_tm), month: monthOf(first.created_at) } : null;
  const waves = sorted.filter(r => r.reason !== 'start' && r.reason !== 'manual').length;
  const last = [...sorted].reverse().find(r => r.reason !== 'start');
  const since = start ? Math.round((current - start.value) * 100) / 100 : 0;
  const lastDelta = last && last.old_tm != null ? Math.round((last.new_tm - last.old_tm) * 100) / 100 : 0;
  return {
    current,
    startedAt: start,
    changeSinceStart: start
      ? `${since > 0 ? '+' : since < 0 ? '−' : ''}${Math.abs(since)} ${unit}${waves ? ` over ${waves} ${waves === 1 ? 'wave' : 'waves'}` : ''}`
      : null,
    lastChange: last
      ? `${lastDelta > 0 ? '+' : lastDelta < 0 ? '−' : ''}${Math.abs(lastDelta)} ${unit}${last.amrap_weight ? ` · after ${last.amrap_weight} × ${last.amrap_reps} AMRAP` : ''}`
      : null,
    history: [...sorted].reverse().map(r => ({ title: `${monthOf(r.created_at)} · ${r.new_tm} ${unit}`, detail: changeLabel(r, lift, unit) })),
  };
}

export interface TmBar {
  label: string;
  value: number;
  next?: boolean;
}

/**
 * Bars for the history chart, oldest first: the training max each wave ran on,
 * ending with the current wave, then the dashed next-wave bar.
 */
export function tmBars(args: {
  rows: TrainingMaxChange[];
  lift: LiftId;
  /** The current wave's training max. */
  waveTm: number;
  cycleIndex?: number;
  restartedAt?: string | null;
  next: number | null;
  now?: Date;
}): TmBar[] {
  const { rows, lift, waveTm, cycleIndex, restartedAt, next, now = new Date() } = args;
  const closed = rows
    .filter(r => r.lift === lift && isAmrapChange(r) && r.old_tm != null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const current = amrapChangeFor(rows, lift, cycleIndex, restartedAt);
  const bars: TmBar[] = closed.map(r => ({ label: monthOf(r.created_at), value: Number(r === current ? waveTm : r.old_tm) }));
  if (!current) bars.push({ label: monthOf(now.toISOString()), value: waveTm });
  const shown = bars.slice(-5);
  if (next != null) shown.push({ label: 'Next', value: next, next: true });
  return shown;
}

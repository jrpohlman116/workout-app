import { AMRAP_MINIMUM, epley, fixedIncrement } from '../programs/fiveThreeOne/engine';
import type { LiftId, TmUpdate, Unit } from '../programs/types';
import type { LoggedSet } from './session';
import type { ShareImageParams } from '../shareImage';

// Words for the session summary and the wave-complete screen. Pure.

const round = (n: number, step = 1) => Math.round(n / step) * step;

/** Back-off sets at target, and the set that missed (1-based), if any. */
export function backoffResult(backoffs: LoggedSet[], target: number): { full: number; dropOffAt: number | null } {
  const miss = backoffs.findIndex(b => b.reps < target);
  return { full: miss === -1 ? backoffs.length : miss, dropOffAt: miss === -1 ? null : miss + 1 };
}

/**
 * "How we got there" (proposal #5): the AMRAP, the e1RM and its 90%, the
 * fixed increment, then the larger of the two, capped at +5%.
 */
export function tmSteps(args: {
  liftName: string;
  lift: LiftId;
  unit: Unit;
  previousTm: number;
  amrap: { weight: number; reps: number };
  update: TmUpdate;
}): string[] {
  const { liftName, lift, unit, previousTm, amrap, update } = args;
  const lower = liftName.toLowerCase();
  const e1rm = epley(amrap.weight, amrap.reps);
  const ninety = round(e1rm * 0.9);
  const steps = [`You lifted ${amrap.weight} ${unit} × ${amrap.reps} on the AMRAP set.`];

  if (update.reason === 'increase' || (update.reason === 'hold' && amrap.reps >= AMRAP_MINIMUM)) {
    const fixed = previousTm + fixedIncrement(lift, unit);
    const cap = round(previousTm * 1.05, 0.5);
    steps.push(`Estimated 1RM ≈ ${round(e1rm)} ${unit}. 90% of that is ${ninety} ${unit}.`);
    steps.push(`You hit the ${AMRAP_MINIMUM}-rep minimum, so ${lower} gets the fixed +${fixedIncrement(lift, unit)} ${unit}: ${fixed} ${unit}.`);
    steps.push(`Ironform takes the larger of the two, capped at +5% (${cap} ${unit}). Result: ${update.newTm} ${unit}.`);
    return steps;
  }
  steps.push(`That's under the ${AMRAP_MINIMUM}-rep minimum.`);
  steps.push(update.reason === 'decrease'
    ? `Your back-offs also fell off on the first set in two sessions this wave, so the training max drops 5%: ${update.newTm} ${unit}.`
    : `One short AMRAP isn't a pattern, so the training max holds at ${update.newTm} ${unit} and you repeat the wave.`);
  return steps;
}

/** "+10 lb", "−7.5 lb", "No change". */
export function tmDelta(previous: number, next: number, unit: string): string {
  const d = Math.round((next - previous) * 100) / 100;
  if (d === 0) return 'No change';
  return `${d > 0 ? '+' : '−'}${Math.abs(d)} ${unit}`;
}

const volume = (sets: LoggedSet[]) => sets.reduce((sum, s) => sum + s.weight * s.reps, 0);

/** "12" when every set hit the same reps, otherwise "10–12". */
function repsLabel(sets: LoggedSet[]): string {
  const reps = sets.map(s => s.reps);
  const low = Math.min(...reps);
  const high = Math.max(...reps);
  return low === high ? `${low}` : `${low}–${high}`;
}

/**
 * What the share image shows for a finished session: the top set as the
 * headline, a bar per main set, back-offs, tonnage and accessories.
 */
export function sessionShare(args: {
  liftName: string;
  eyebrow: string;
  programName?: string;
  date?: Date;
  unit: Unit;
  top: LoggedSet | null;
  backoffs: LoggedSet[];
  accessories: { name: string; sets: LoggedSet[] }[];
}): { params: ShareImageParams; text: string } {
  const { liftName, eyebrow, programName, unit, top, backoffs } = args;
  const done = args.accessories.filter(a => a.sets.length > 0);
  const tonnage = Math.round(volume(top ? [top, ...backoffs] : backoffs) + done.reduce((sum, a) => sum + volume(a.sets), 0));
  const stats = [
    ...(backoffs.length ? [{ label: 'Back-offs', value: `${backoffs.length} ${backoffs.length === 1 ? 'set' : 'sets'}` }] : []),
    { label: 'Tonnage', value: `${tonnage.toLocaleString()} ${unit}` },
    ...(args.accessories.length ? [{ label: 'Accessories', value: `${done.length} of ${args.accessories.length}` }] : []),
  ];
  const params: ShareImageParams = {
    liftName,
    waveLabel: eyebrow,
    programName,
    dateLabel: args.date?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    heroLabel: top ? 'Top set' : 'Tonnage',
    heroValue: top ? top.weight : tonnage,
    heroSuffix: top ? `× ${top.reps}` : undefined,
    unit,
    tonnage,
    sets: [
      ...(top ? [{ ...top, kind: 'top' as const }] : []),
      ...backoffs.map(b => ({ ...b, kind: 'backoff' as const })),
    ],
    stats,
    accessories: done.map(a => ({ name: a.name, setsCompleted: a.sets.length, reps: repsLabel(a.sets) })),
  };
  const text = top ? `${liftName}: ${top.weight} ${unit} × ${top.reps} top set` : `${liftName}: ${tonnage.toLocaleString()} ${unit} lifted`;
  return { params, text };
}

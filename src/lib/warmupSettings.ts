import { BAR_WEIGHTS, getRoundingIncrement, type WarmupOptions, type WarmupPreset } from './calculations';

// The lifter's bar and warm-up choices, read from the profile.

export type WarmupLift = 'squat' | 'bench' | 'deadlift' | 'ohp';
export type Unit = 'lb' | 'kg';

export interface WarmupSettings {
  preset?: WarmupPreset;
  /** Lifter's own starting weight per lift, kept per unit. */
  start?: Partial<Record<Unit, Partial<Record<WarmupLift, number>>>>;
  /** Heavy walk-out before squat and bench top sets. Off unless chosen. */
  walkout?: boolean;
}

interface ProfileFields {
  bar_weight_lb?: number | null;
  bar_weight_kg?: number | null;
  warmup_settings?: WarmupSettings | null;
}

export const BAR_OPTIONS: Record<Unit, number[]> = { lb: [45, 35], kg: [20, 15] };

export function barWeightFor(profile: ProfileFields | null | undefined, unit: string): number {
  const mine = unit === 'kg' ? profile?.bar_weight_kg : profile?.bar_weight_lb;
  return Number(mine) || (BAR_WEIGHTS[unit] ?? BAR_WEIGHTS.lb);
}

const asWarmupLift = (lift: string): WarmupLift =>
  lift === 'bench' || lift === 'upper' ? 'bench' : lift === 'deadlift' || lift === 'ohp' ? lift : 'squat';

/** Everything calculateWarmupSets needs from the profile for one lift. */
export function warmupOptions(profile: ProfileFields | null | undefined, unit: string, lift: string): WarmupOptions {
  const settings = profile?.warmup_settings;
  return {
    bar: barWeightFor(profile, unit),
    preset: settings?.preset ?? 'standard',
    start: settings?.start?.[unit === 'kg' ? 'kg' : 'lb']?.[asWarmupLift(lift)],
  };
}

/**
 * The optional heavy walk-out: hold 105–110% of the top set, no rep.
 * Null when it's off, for deadlift and overhead press, and on deload weeks.
 */
export function walkoutFor(
  profile: ProfileFields | null | undefined,
  topSetWeight: number,
  unit: string,
  lift: string,
  isDeload = false,
): { low: number; high: number } | null {
  const key = asWarmupLift(lift);
  if (!profile?.warmup_settings?.walkout || isDeload || topSetWeight <= 0 || (key !== 'squat' && key !== 'bench')) return null;
  const step = getRoundingIncrement(unit);
  const at = (percent: number) => Math.round((topSetWeight * percent) / 100 / step) * step;
  return { low: at(105), high: at(110) };
}

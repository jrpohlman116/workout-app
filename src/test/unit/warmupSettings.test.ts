import { describe, it, expect } from 'vitest';
import { calculateWarmupSets, type WarmupOptions } from '../../lib/calculations';
import { barWeightFor, walkoutFor, warmupOptions } from '../../lib/warmupSettings';

const sets = (top: number, lift: string, options?: WarmupOptions, unit = 'lb') =>
  calculateWarmupSets(top, unit, lift, options).fixedSets.map(s => `${s.weight}x${s.reps}`);

describe('Standard warm-ups (the table in the warm-ups write-up)', () => {
  it.each([
    [130, 'bench', ['45x10', '70x5', '90x3', '110x1', '120x1']],
    [75, 'ohp', ['45x10', '55x3', '65x1', '70x1']],
    [225, 'squat', ['45x10', '90x5', '125x5', '160x3', '190x1', '205x1']],
    [300, 'deadlift', ['135x5', '165x5', '210x3', '255x1', '275x1']],
  ])('%i lb %s', (top, lift, expected) => {
    expect(sets(top, lift)).toEqual(expected);
  });

  it('starts deadlift at 135 only once the top set is 185 or more', () => {
    expect(sets(180, 'deadlift')[0]).toBe('45x10');
    expect(sets(185, 'deadlift')[0]).toBe('135x5');
  });

  it('never repeats a weight or reaches the top set, however light', () => {
    for (let top = 45; top <= 700; top += 5) {
      for (const preset of ['quick', 'standard', 'thorough'] as const) {
        const weights = calculateWarmupSets(top, 'lb', 'squat', { preset }).fixedSets.map(s => s.weight);
        expect([...weights].sort((a, b) => a - b)).toEqual(weights);
        expect(new Set(weights).size).toBe(weights.length);
        expect(weights.slice(1).every(w => w < top)).toBe(true);
      }
    }
  });
});

describe('presets, start weight and bar', () => {
  it('Quick is the bar, 55% and 85%', () => {
    expect(sets(225, 'squat', { preset: 'quick' })).toEqual(['45x10', '125x5', '190x1']);
  });

  it('Thorough adds 30% and 95%', () => {
    expect(sets(315, 'squat', { preset: 'thorough' })).toEqual(['45x10', '95x5', '125x5', '175x5', '220x3', '270x1', '290x1', '300x1']);
  });

  it('a lifter’s own start replaces the bar and the sets under it', () => {
    expect(sets(225, 'squat', { start: 135 })).toEqual(['135x5', '160x3', '190x1', '205x1']);
  });

  it('ignores a start that is not under the top set', () => {
    expect(sets(130, 'bench', { start: 135 })[0]).toBe('45x10');
  });

  it('uses a 35 lb bar', () => {
    expect(sets(75, 'ohp', { bar: 35 })).toEqual(['35x10', '55x3', '65x1', '70x1']);
  });

  it('works in kg with a 15 kg bar', () => {
    expect(sets(100, 'deadlift', { bar: 15 }, 'kg')).toEqual(['60x5', '70x3', '85x1', '92.5x1']);
  });

  it('leaves the 92% single out when the flow has its own approach single', () => {
    expect(sets(130, 'bench', { approachSingle: true })).toEqual(['45x10', '70x5', '90x3', '110x1']);
  });
});

describe('profile settings', () => {
  const profile = {
    bar_weight_lb: 35, bar_weight_kg: 15,
    warmup_settings: { preset: 'quick' as const, walkout: true, start: { lb: { bench: 65 } } },
  };

  it('reads the bar, preset and start for the lift and unit', () => {
    expect(warmupOptions(profile, 'lb', 'bench')).toEqual({ bar: 35, preset: 'quick', start: 65 });
    expect(warmupOptions(profile, 'kg', 'bench')).toEqual({ bar: 15, preset: 'quick', start: undefined });
  });

  it('falls back to the defaults for a profile without them', () => {
    expect(warmupOptions({}, 'lb', 'squat')).toEqual({ bar: 45, preset: 'standard', start: undefined });
    expect(barWeightFor(null, 'kg')).toBe(20);
  });

  it('gives the walk-out for squat and bench only, never on deload', () => {
    expect(walkoutFor(profile, 225, 'lb', 'squat')).toEqual({ low: 235, high: 250 });
    expect(walkoutFor(profile, 130, 'lb', 'bench')).toEqual({ low: 135, high: 145 });
    expect(walkoutFor(profile, 300, 'lb', 'deadlift')).toBeNull();
    expect(walkoutFor(profile, 75, 'lb', 'ohp')).toBeNull();
    expect(walkoutFor(profile, 225, 'lb', 'squat', true)).toBeNull();
    expect(walkoutFor({}, 225, 'lb', 'squat')).toBeNull();
  });
});

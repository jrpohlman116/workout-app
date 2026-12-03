import { describe, it, expect } from 'vitest';
import { sessionShare } from '../../../lib/today/summary';

const base = {
  liftName: 'Bench press',
  eyebrow: 'Intensification',
  unit: 'lb' as const,
  top: { weight: 125, reps: 3 },
  backoffs: [{ weight: 115, reps: 3 }, { weight: 115, reps: 3 }],
  accessories: [
    { name: 'Cable Rows', sets: [{ weight: 50, reps: 12 }, { weight: 50, reps: 12 }] },
    { name: 'Dumbbell Press', sets: [{ weight: 40, reps: 10 }, { weight: 40, reps: 12 }] },
    { name: 'Tricep Pressdowns', sets: [] },
  ],
};

describe('sessionShare', () => {
  it('leads with the top set and counts everything lifted as tonnage', () => {
    const { params, text } = sessionShare(base);
    expect(params).toMatchObject({ liftName: 'Bench press', waveLabel: 'Intensification', heroLabel: 'Top set', heroValue: 125, heroSuffix: '× 3', unit: 'lb' });
    expect(params.sets).toEqual([
      { weight: 125, reps: 3, kind: 'top' },
      { weight: 115, reps: 3, kind: 'backoff' },
      { weight: 115, reps: 3, kind: 'backoff' },
    ]);
    expect(params.stats).toEqual([
      { label: 'Back-offs', value: '2 sets' },
      { label: 'Tonnage', value: '3,145 lb' },
      { label: 'Accessories', value: '2 of 3' },
    ]);
    // 125×3 + 115×3×2 + 50×12×2 + 40×10 + 40×12
    expect(params.tonnage).toBe(375 + 690 + 1200 + 400 + 480);
    expect(text).toBe('Bench press: 125 lb × 3 top set');
  });

  it('names the program and dates the image', () => {
    const { params } = sessionShare({ ...base, programName: '5/3/1', date: new Date('2026-12-02T12:00:00') });
    expect(params).toMatchObject({ programName: '5/3/1', dateLabel: 'Dec 2, 2026' });
  });

  it('lists only the accessories that were done, with their rep range', () => {
    expect(sessionShare(base).params.accessories).toEqual([
      { name: 'Cable Rows', setsCompleted: 2, reps: '12' },
      { name: 'Dumbbell Press', setsCompleted: 2, reps: '10–12' },
    ]);
  });

  it('leads with tonnage when there was no top set', () => {
    const { params, text } = sessionShare({ ...base, top: null, accessories: [] });
    expect(params).toMatchObject({ heroLabel: 'Tonnage', heroValue: 690, tonnage: 690 });
    expect(text).toBe('Bench press: 690 lb lifted');
  });
});

import { describe, it, expect } from 'vitest';
import {
  EXERCISE_MUSCLES, MAIN_LIFT_MUSCLES, MUSCLE_LABELS, MUSCLE_ORDER,
  musclesForExercise, muscleList, sessionMuscles, type Muscle,
} from '../../lib/muscles';
import { BODY_VIEWS } from '../../lib/muscleMapShapes';
import { additionalExercises, baseExercises, generalSupportExercises, weakPointExercisesMap } from '../../lib/exercises';

// Every exercise name the app can put on a day, pick from the catalog, or
// suggest as a weak-point accessory.
const appExercises = new Set<string>([
  ...Object.values(baseExercises).flat().map(e => e.name),
  ...additionalExercises.map(e => e.name),
  ...Object.values(generalSupportExercises).flat(),
  ...Object.values(weakPointExercisesMap).flatMap(points => Object.values(points).flat()),
]);

const drawn = new Set(BODY_VIEWS.flatMap(v => v.muscles.map(s => s.muscle)));

describe('muscle mapping', () => {
  it('maps every exercise the app can prescribe', () => {
    const missing = [...appExercises].filter(name => !musclesForExercise(name));
    expect(missing).toEqual([]);
  });

  it('maps every main lift', () => {
    for (const lift of ['squat', 'bench', 'deadlift', 'ohp'] as const) {
      expect(MAIN_LIFT_MUSCLES[lift].primary.length).toBeGreaterThan(0);
    }
    expect(MAIN_LIFT_MUSCLES.squat.primary).toEqual(['quads', 'glutes', 'adductors']);
    expect(MAIN_LIFT_MUSCLES.bench.primary).toEqual(['chest', 'triceps']);
    expect(MAIN_LIFT_MUSCLES.deadlift.primary).toEqual(['glutes', 'hamstrings', 'lowerBack']);
    expect(MAIN_LIFT_MUSCLES.ohp.primary).toEqual(['shoulders', 'triceps']);
  });

  it('gives every exercise a primary muscle and never lists one as both', () => {
    for (const [name, t] of Object.entries(EXERCISE_MUSCLES)) {
      expect(t.primary.length, name).toBeGreaterThan(0);
      expect(t.primary.filter(m => t.secondary.includes(m)), name).toEqual([]);
    }
  });

  it('draws and labels every muscle it can name', () => {
    const used = new Set<Muscle>(
      [...Object.values(EXERCISE_MUSCLES), ...Object.values(MAIN_LIFT_MUSCLES)].flatMap(t => [...t.primary, ...t.secondary]),
    );
    for (const m of used) {
      expect(drawn.has(m), m).toBe(true);
      expect(MUSCLE_LABELS[m], m).toBeTruthy();
      expect(MUSCLE_ORDER, m).toContain(m);
    }
    for (const m of drawn) expect(MUSCLE_ORDER, m).toContain(m);
  });

  it('matches names regardless of case and spacing', () => {
    expect(musclesForExercise('romanian deadlift')).toBe(EXERCISE_MUSCLES['Romanian Deadlift']);
    expect(musclesForExercise(' Chest Supported Rows ')).toBe(EXERCISE_MUSCLES['Chest-Supported Rows']);
    expect(musclesForExercise('Underwater basket weaving')).toBeNull();
  });
});

describe('sessionMuscles', () => {
  it('combines the main lift and accessories, primary winning over secondary', () => {
    const result = sessionMuscles({ lift: 'squat', exercises: ['Romanian Deadlift', 'Leg Curls'] });
    // Hamstrings are secondary for the squat but primary for RDLs and curls.
    expect(result.primary).toEqual(['glutes', 'quads', 'adductors', 'hamstrings']);
    expect(result.secondary).toEqual(['forearms', 'abs', 'lowerBack', 'calves']);
    expect(result.unmapped).toEqual([]);
  });

  it('leaves out the main lift when it wasn’t done', () => {
    const result = sessionMuscles({ lift: null, exercises: ['Tricep Pressdowns'] });
    expect(result).toEqual({ primary: ['triceps'], secondary: [], unmapped: [] });
  });

  it('lists custom exercises it can’t map, once each', () => {
    const result = sessionMuscles({ lift: 'bench', exercises: ['My Weird Press', 'My Weird Press', 'Face Pulls'] });
    expect(result.unmapped).toEqual(['My Weird Press']);
    expect(result.primary).toEqual(['rearDelts', 'chest', 'upperBack', 'triceps']);
    expect(result.secondary).toEqual(['traps', 'shoulders']);
  });
});

describe('muscleList', () => {
  it('reads as a sentence-case list', () => {
    expect(muscleList([])).toBe('');
    expect(muscleList(['quads'])).toBe('Quads');
    expect(muscleList(['quads', 'lowerBack'])).toBe('Quads and lower back');
    expect(muscleList(['chest', 'triceps', 'rearDelts'])).toBe('Chest, triceps and rear delts');
  });
});

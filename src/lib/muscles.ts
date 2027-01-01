import type { LiftId } from './programs/types';

// Which muscles an exercise works, for the muscle map on the finished
// session page. Just for fun: this only colors a picture, so it never feeds
// programming, substitutions or volume credit (those use
// EXERCISE_MUSCLE_GROUPS in exercises.ts, which is tuned for a different
// job). "Primary" is what the exercise is mainly for; "secondary" is what
// clearly works alongside it. Small stabilizer roles are left out.

export type Muscle =
  | 'chest' | 'shoulders' | 'rearDelts' | 'biceps' | 'triceps' | 'forearms'
  | 'abs' | 'obliques' | 'traps' | 'upperBack' | 'lats' | 'lowerBack'
  | 'glutes' | 'quads' | 'adductors' | 'hamstrings' | 'calves' | 'shins';

/** Top of the body to the bottom, the order lists are shown in. */
export const MUSCLE_ORDER: Muscle[] = [
  'traps', 'shoulders', 'rearDelts', 'chest', 'upperBack', 'lats', 'biceps', 'triceps', 'forearms',
  'abs', 'obliques', 'lowerBack', 'glutes', 'quads', 'adductors', 'hamstrings', 'calves', 'shins',
];

export const MUSCLE_LABELS: Record<Muscle, string> = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  rearDelts: 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  traps: 'Traps',
  upperBack: 'Upper back',
  lats: 'Lats',
  lowerBack: 'Lower back',
  glutes: 'Glutes',
  quads: 'Quads',
  adductors: 'Adductors',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  shins: 'Shins',
};

export interface MuscleTargets {
  primary: Muscle[];
  secondary: Muscle[];
}

const t = (primary: Muscle[], secondary: Muscle[] = []): MuscleTargets => ({ primary, secondary });

// Shared patterns, so every variation of a lift lights up the same way.
const SQUAT = t(['quads', 'glutes', 'adductors'], ['hamstrings', 'lowerBack', 'abs']);
const BENCH = t(['chest', 'triceps'], ['shoulders']);
const DEADLIFT = t(['glutes', 'hamstrings', 'lowerBack'], ['quads', 'adductors', 'traps', 'lats', 'upperBack', 'forearms']);
const OHP = t(['shoulders', 'triceps'], ['traps', 'upperBack', 'abs']);
const PARTIAL_PULL = t(['glutes', 'lowerBack', 'traps'], ['hamstrings', 'upperBack', 'forearms']);
const LEG_PRESS_PATTERN = t(['quads', 'glutes'], ['adductors']);
const GOBLET = t(['quads', 'glutes'], ['adductors', 'abs']);
const LUNGE = t(['quads', 'glutes'], ['adductors', 'hamstrings']);
const SINGLE_LEG_SQUAT = t(['quads', 'glutes'], ['adductors']);
const RDL = t(['hamstrings', 'glutes'], ['lowerBack', 'forearms']);
const HIP_THRUST = t(['glutes'], ['hamstrings']);
const HIP_ABDUCTION = t(['glutes']);
const LEG_CURL = t(['hamstrings'], ['calves']);
const SLIDER_CURL = t(['hamstrings'], ['glutes']);
const CALVES = t(['calves']);
const FLYE = t(['chest'], ['shoulders']);
const DB_PRESS = t(['chest'], ['triceps', 'shoulders']);
const INCLINE = t(['chest', 'shoulders'], ['triceps']);
const TRICEPS = t(['triceps']);
const CURL = t(['biceps'], ['forearms']);
const CHIN_UP = t(['lats', 'biceps'], ['upperBack', 'forearms']);
const PULL_UP = t(['lats'], ['biceps', 'upperBack', 'forearms']);
const ROW = t(['lats', 'upperBack'], ['biceps', 'rearDelts']);
const BARBELL_ROW = t(['lats', 'upperBack'], ['biceps', 'rearDelts', 'lowerBack']);
const REAR_DELT = t(['rearDelts'], ['upperBack']);
const LATERAL_RAISE = t(['shoulders'], ['traps']);
const PLANK = t(['abs'], ['obliques', 'shoulders']);
const CRUNCH = t(['abs'], ['obliques']);
const AB_WHEEL = t(['abs'], ['obliques', 'lats']);
const PUSH_UP = t(['chest', 'shoulders'], ['triceps', 'abs']);

/** Main lifts by program lift id. */
export const MAIN_LIFT_MUSCLES: Record<LiftId, MuscleTargets> = {
  squat: SQUAT,
  bench: BENCH,
  deadlift: DEADLIFT,
  ohp: OHP,
};

/**
 * Every exercise the app can prescribe or suggest, plus the substitutes in
 * the exercise_substitutions table. Names match exercises.ts exactly.
 */
export const EXERCISE_MUSCLES: Record<string, MuscleTargets> = {
  // Squat and its variations
  'Box Squats': SQUAT,
  'Pause Squats': SQUAT,
  '3-Second Pause Squat': SQUAT,
  'Anderson Squats': SQUAT,
  'Pin Squats': SQUAT,
  'Tempo Squats': SQUAT,
  'Safety Bar Box Squats': SQUAT,
  'Safety Bar Squats': t(['quads', 'glutes'], ['adductors', 'upperBack', 'lowerBack']),
  'High Bar Squats': t(['quads', 'glutes'], ['adductors', 'lowerBack']),
  'Front Squats': t(['quads'], ['glutes', 'abs', 'upperBack']),
  'Zercher Squats': t(['quads', 'glutes'], ['upperBack', 'abs', 'biceps']),
  'Belt Squats': LEG_PRESS_PATTERN,
  'Hack Squats': t(['quads'], ['glutes']),

  // Other quad and single-leg work
  'Leg Press': LEG_PRESS_PATTERN,
  'Goblet Squats': GOBLET,
  'Kettlebell Squats': GOBLET,
  'Dumbbell Squats': GOBLET,
  'Bodyweight Squats': t(['quads', 'glutes'], ['adductors']),
  'Bulgarian Split Squats': LUNGE,
  'Split Squats': LUNGE,
  'Walking Lunges': LUNGE,
  'Static Lunges': LUNGE,
  'Reverse Lunges': LUNGE,
  'Lunges': LUNGE,
  'Step-Ups': t(['quads', 'glutes'], ['hamstrings']),
  'Single-Leg Squats': SINGLE_LEG_SQUAT,
  'Pistol Squats': SINGLE_LEG_SQUAT,
  'Leg Extensions': t(['quads']),
  'Sissy Squats': t(['quads']),
  'Spanish Squats': t(['quads']),
  'Terminal Knee Extensions': t(['quads']),

  // Deadlift and its variations
  'Deficit Deadlift': DEADLIFT,
  'Paused Deadlifts': DEADLIFT,
  'Tempo Deadlifts': DEADLIFT,
  'Trap Bar Deadlifts': t(['quads', 'glutes', 'hamstrings'], ['lowerBack', 'traps', 'forearms']),
  'Rack Pulls': PARTIAL_PULL,
  'Pin Pulls': PARTIAL_PULL,
  'Partial Deadlifts': PARTIAL_PULL,

  // Hinges and posterior chain
  'Romanian Deadlift': RDL,
  'B Stance RDLs': t(['hamstrings', 'glutes'], ['lowerBack']),
  'Kickstand RDL': t(['hamstrings', 'glutes'], ['lowerBack']),
  'Single-Leg RDL': t(['hamstrings', 'glutes'], ['lowerBack']),
  'Stiff-Leg Deadlift': t(['hamstrings', 'lowerBack'], ['glutes']),
  'Good Mornings': t(['hamstrings', 'lowerBack'], ['glutes']),
  'Back Extensions': t(['lowerBack', 'glutes'], ['hamstrings']),
  'Reverse Hyperextensions': t(['glutes', 'lowerBack'], ['hamstrings']),
  'Cable Pull-Throughs': t(['glutes', 'hamstrings'], ['lowerBack']),
  'Kettlebell Swings': t(['glutes', 'hamstrings'], ['lowerBack', 'abs']),
  'Bird Dog': t(['lowerBack'], ['glutes', 'abs']),
  'Hip Thrusts': HIP_THRUST,
  'Single-Leg Hip Thrusts': HIP_THRUST,
  'Glute Bridges': HIP_THRUST,
  'Hip Abduction': HIP_ABDUCTION,
  'Cable Hip Abduction': HIP_ABDUCTION,
  'Lateral Band Walks': HIP_ABDUCTION,
  'Clamshells': HIP_ABDUCTION,
  'Fire Hydrants': HIP_ABDUCTION,

  // Hamstring curls
  'Leg Curls': LEG_CURL,
  'Eccentric Leg Curls': LEG_CURL,
  'Partner Hamstring Curls': t(['hamstrings']),
  'Nordic Curls': t(['hamstrings']),
  'Glute Ham Raise': t(['hamstrings'], ['glutes', 'calves']),
  'Slider Hamstring Curls': SLIDER_CURL,
  'Slider Curls': SLIDER_CURL,
  'Stability Ball Curls': SLIDER_CURL,

  // Calves and shins
  'Calf Raises': CALVES,
  'Standing Calf Raises': CALVES,
  'Seated Calf Raises': CALVES,
  'Single-Leg Calf Raises': CALVES,
  'Single-Leg Seated Calf Raises': CALVES,
  'Donkey Calf Raises': CALVES,
  'Leg Press Calf Raises': CALVES,
  'Jump Rope': CALVES,
  'Tibialis Raises': t(['shins']),

  // Bench and its variations
  'Pause Bench': BENCH,
  '3-Second Pause Bench': BENCH,
  'Feet-Up Bench': BENCH,
  'Spoto Press': BENCH,
  'Pin Press': BENCH,
  'Board Press': BENCH,
  'Floor Press': BENCH,
  'Close-Grip Bench': t(['triceps', 'chest'], ['shoulders']),
  'Lockout Bench': t(['triceps'], ['chest', 'shoulders']),
  'JM Press': t(['triceps'], ['chest']),
  'Incline Bench': INCLINE,
  'Incline Barbell Press': INCLINE,
  'Incline DB Press': INCLINE,
  'Dumbbell Press': DB_PRESS,
  'Deep Stretch DB Bench': DB_PRESS,
  'Dips': t(['chest', 'triceps'], ['shoulders']),

  // Chest isolation and push-ups
  'Chest Flyes': FLYE,
  'Cable Flyes': FLYE,
  'Dumbbell Flyes': FLYE,
  'Pec Deck Flyes': FLYE,
  'Low-to-High Cable Flyes': FLYE,
  'High-to-Low Cable Flyes': FLYE,
  'Resistance Band Flyes': FLYE,
  'Push-Up Plus': PUSH_UP,
  'Push-Ups with feet elevated': PUSH_UP,
  'Close-Grip Push-Ups': t(['triceps', 'chest'], ['shoulders']),

  // Triceps
  'Tricep Pressdowns': TRICEPS,
  'Rope Pressdowns': TRICEPS,
  'Overhead Tricep Extension': TRICEPS,
  'Skull Crushers': TRICEPS,

  // Shoulders
  'Overhead Press': OHP,
  'Seated DB Press': t(['shoulders'], ['triceps', 'traps']),
  'Landmine Press': t(['shoulders', 'chest'], ['triceps']),
  'Lateral Raise Complex': LATERAL_RAISE,
  'Standard Lateral Raises': LATERAL_RAISE,
  'Cable Lateral Raises': LATERAL_RAISE,
  'Lu Raises': LATERAL_RAISE,
  'Upright Rows': t(['shoulders', 'traps'], ['biceps']),
  'Face Pulls': t(['rearDelts', 'upperBack'], ['traps']),
  'Rear Delt Flyes': REAR_DELT,
  'Seated Rear Delt Flyes': REAR_DELT,
  'Bent-Over Lateral Raises': REAR_DELT,
  'Reverse Flyes': REAR_DELT,
  'Reverse Pec Deck': REAR_DELT,
  'Band Pull-Aparts': t(['rearDelts', 'upperBack']),
  'W Raises': t(['rearDelts', 'upperBack']),

  // Traps
  'Shrugs': t(['traps'], ['forearms']),
  'Overhead Shrugs': t(['traps'], ['shoulders']),

  // Back
  'Chin-Ups': CHIN_UP,
  'Weighted Chin-Ups': CHIN_UP,
  'Assisted Chin-Ups': CHIN_UP,
  'Underhand Lat Pulldowns': t(['lats', 'biceps'], ['upperBack']),
  'Pull-Ups': PULL_UP,
  'Weighted Pull-Ups': PULL_UP,
  'Neutral Grip Pull-Ups': PULL_UP,
  'Lat Pulldowns': t(['lats'], ['biceps', 'upperBack']),
  'Straight-Arm Pulldowns': t(['lats'], ['triceps']),
  'Dumbbell Pullovers': t(['lats', 'chest'], ['triceps']),
  'Resistance Band Pullovers': t(['lats'], ['chest', 'triceps']),
  'Cable Rows': ROW,
  'One-Arm DB Rows': ROW,
  'Dumbbell Rows': ROW,
  'Chest-Supported Rows': t(['upperBack', 'lats'], ['rearDelts', 'biceps']),
  'High Rows': t(['upperBack', 'rearDelts'], ['lats', 'biceps']),
  'Barbell Rows': BARBELL_ROW,
  'Pendlay Rows': BARBELL_ROW,
  'T-Bar Rows': BARBELL_ROW,

  // Arms
  'Barbell Curls': CURL,
  'EZ Bar Curls': CURL,
  'Dumbbell Curls': CURL,
  'Cable Curls': CURL,
  'Hammer Curls': t(['biceps', 'forearms']),

  // Core
  'Plank': PLANK,
  'Plank Variations': PLANK,
  'Abs': CRUNCH,
  'Cable Crunches': CRUNCH,
  'Decline Sit-Ups': CRUNCH,
  'Dead Bug': CRUNCH,
  'Ab Wheel': AB_WHEEL,
  'Ab Wheel Rollouts': AB_WHEEL,
  'Hanging Leg Raises': t(['abs'], ['obliques', 'forearms']),
  'Pallof Press': t(['obliques', 'abs']),

  // Carries
  'Farmer Walks': t(['forearms', 'traps'], ['abs', 'obliques']),
  'Suitcase Carry': t(['obliques', 'forearms'], ['traps', 'abs']),
  'Overhead Carry': t(['shoulders'], ['traps', 'triceps', 'abs', 'obliques']),
  'Rack Position Carry': t(['upperBack', 'abs'], ['traps', 'obliques', 'forearms']),
};

const normalize = (name: string) => name.trim().toLowerCase().replace(/[\s-]+/g, ' ');
const BY_NORMALIZED = new Map(Object.entries(EXERCISE_MUSCLES).map(([name, targets]) => [normalize(name), targets]));

/** Muscles for an exercise name, ignoring case and spacing; null when it isn't mapped. */
export function musclesForExercise(name: string): MuscleTargets | null {
  return EXERCISE_MUSCLES[name] ?? BY_NORMALIZED.get(normalize(name)) ?? null;
}

export interface SessionMuscles extends MuscleTargets {
  /** Exercises done that have no mapping (custom names), left off the map. */
  unmapped: string[];
}

/**
 * Muscles a finished session worked. A muscle any exercise works as primary
 * is primary; otherwise it's secondary if any exercise works it at all.
 */
export function sessionMuscles(args: { lift: LiftId | null; exercises: string[] }): SessionMuscles {
  const primary = new Set<Muscle>();
  const secondary = new Set<Muscle>();
  const unmapped: string[] = [];
  const add = (targets: MuscleTargets) => {
    targets.primary.forEach(m => primary.add(m));
    targets.secondary.forEach(m => secondary.add(m));
  };
  if (args.lift) add(MAIN_LIFT_MUSCLES[args.lift]);
  for (const name of args.exercises) {
    const targets = musclesForExercise(name);
    if (targets) add(targets);
    else if (!unmapped.includes(name)) unmapped.push(name);
  }
  return {
    primary: MUSCLE_ORDER.filter(m => primary.has(m)),
    secondary: MUSCLE_ORDER.filter(m => secondary.has(m) && !primary.has(m)),
    unmapped,
  };
}

/** "Quads, glutes and adductors" */
export function muscleList(muscles: Muscle[]): string {
  const words = muscles.map((m, i) => (i === 0 ? MUSCLE_LABELS[m] : MUSCLE_LABELS[m].toLowerCase()));
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

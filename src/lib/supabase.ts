import { createClient } from '@supabase/supabase-js';
import type { ProgramId, DaysPerWeek } from './programs/types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

import type { WarmupSettings } from './warmupSettings';
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  },
});

// Juggernaut weak point zones — set per lift during onboarding, editable in profile
export type StickingPoint = 'in_the_hole' | 'mid_range' | 'lockout';

export interface WeakPoints {
  squat: StickingPoint[];
  bench: StickingPoint[];
  deadlift: StickingPoint[];
  upper?: StickingPoint[];
}

export interface UserProfile {
  id: string;
  // Training maxes — all Juggernaut percentages are calculated against these (= tested × 0.90)
  squat_max: number;
  bench_max: number;
  deadlift_max: number;
  current_cycle: number;
  current_week: number;
  onboarding_completed: boolean;
  bodyweight?: number;
  gender?: string;
  unit_preference?: string;
  dark_mode?: boolean;
  /** @deprecated Replaced by weak_points system. Kept until profile UI is updated. */
  program_variation?: 'standard' | 'bbb' | 'bbs';
  available_plates_lb?: number[];
  available_plates_kg?: number[];
  // Tested / competition maxes — best actual 1RM lifted (= training max / 0.90 approx.)
  squat_tested_max?: number;
  bench_tested_max?: number;
  deadlift_tested_max?: number;
  // Juggernaut fields
  meet_date?: string;           // ISO date (YYYY-MM-DD) — drives wave schedule
  program_start_date?: string;  // ISO date — combined with meet_date to reconstruct schedule
  program_restarted_at?: string | null; // ISO timestamp — sessions logged before this don't count as complete
  current_week_index?: number;  // explicit pointer into the wave schedule; null = derive from today's date
  weak_points?: WeakPoints;     // sticking points per lift
  split_style?: 'upper_lower' | 'full_body'; // where squat variation work lives; null = upper_lower
  weak_points_reviewed_cycle?: number | null; // program-neutral: last cycle index the user confirmed/edited weak points for
  program_id?: ProgramId;                     // defaults to 'juggernaut' in the database
  days_per_week?: DaysPerWeek;                // defaults to 4
  program_state?: Record<string, unknown>;    // program-specific carried state
  ohp_max?: number | null;                    // optional overhead press training max
  ohp_tested_max?: number | null;
  // Onboarding answers and Today preferences (UX overhaul, phases 3 and 7)
  training_goal?: 'compete' | 'stronger' | 'lift_and_run' | null;
  running_days_per_week?: '0' | '1-2' | '3+' | null;
  last_time_available?: 30 | 45 | 60 | null;
  warmup_display?: 'collapsed' | 'open' | 'off';
  rest_seconds?: { warmup: number; main: number; accessory: number };
  bar_weight_lb?: number;
  bar_weight_kg?: number;
  warmup_settings?: WarmupSettings;
  created_at: string;
  updated_at: string;
}

export interface WorkoutSession {
  id: string;
  user_id: string;
  lift_type: 'squat' | 'bench' | 'deadlift' | 'ohp' | 'upper';
  cycle: number;
  week: number;
  weight_lifted: number;
  reps_performed: number;
  calculated_1rm: number;
  completed_at: string;
  created_at: string;
  is_1rm_test?: boolean;
  notes?: string;
  // Juggernaut fields
  wave?: 10 | 8 | 5 | 3;
  phase?: 'accumulation' | 'intensification' | 'realization' | 'deload';
  rpe?: number;
  // Per-set weight/reps/RPE/VBT for the main lift's top sets — the fields
  // above only capture the top set. Optional: sessions saved before this
  // field existed, and upper-body days (no main lift), have it unset.
  main_sets_data?: { reps: string; weight: string; rpe?: string; vbt?: string; kind?: 'top' | 'backoff' | 'secondary'; checked?: boolean }[];
  program_id?: ProgramId;
  day_id?: string;
  // Readiness and time limits the session ran under (phase 2 of the UX overhaul).
  readiness_state?: 'green' | 'yellow' | 'red' | null;
  readiness_score?: number | null;
  time_available_min?: 30 | 45 | 60 | null;
  /** True when readiness or time lowered the back-off cap; such sessions skip the back-off rules. */
  backoffs_capped?: boolean;
  backoff_cap?: number | null;
}

export type TrainingMaxChangeReason = 'start' | 'increase' | 'hold' | 'decrease' | 'manual' | 'reset';

/** One row of a lift's training max history (table training_max_changes). */
export interface TrainingMaxChange {
  id: string;
  user_id: string;
  lift: 'squat' | 'bench' | 'deadlift' | 'ohp';
  old_tm: number | null;
  new_tm: number;
  reason: TrainingMaxChangeReason;
  amrap_weight: number | null;
  amrap_reps: number | null;
  e1rm: number | null;
  explanation: string | null;
  cycle_index: number | null;
  created_at: string;
}

export interface WorkoutTemplate {
  id: string;
  user_id: string;
  lift_type: 'squat' | 'bench' | 'deadlift' | 'ohp';
  program_variation: 'standard' | 'bbb' | 'bbs';
  exercises_data: {
    name: string;
    reps: string;
    sets: number;
    isBodyweight: boolean;
  }[];
  created_at: string;
  updated_at: string;
}

export interface ExerciseSubstitution {
  id: string;
  original_exercise: string;
  substitute_exercise: string;
  description: string;
  equipment_needed: string;
  difficulty: 'easier' | 'similar' | 'harder';
  muscle_groups: string[];
  created_at: string;
}

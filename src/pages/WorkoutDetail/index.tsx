import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { calculateOneRepMax, calculateTrainingMax, calculateBackoffSets, applyVariationCredit, getPeakingWeekNote, JuggernautSetsConfig, getRoundingIncrement, DEFAULT_PLATES_LB, DEFAULT_PLATES_KG, WarmupFeel } from '../../lib/calculations';
import { toSetsConfig } from '../../lib/programs/prescription';
import { sessionProgramFields } from '../../lib/programs/session';
import { trainingMaxFor, hasTrainingMax, type MaxEstimate } from '../../lib/programs/maxes';
import { backoffStateFromHistory, withBackoffState } from '../../lib/programs/backoffs';
import { recordManualTrainingMax, recordTrainingMaxChange } from '../../lib/programs/tmChanges';
import OhpMaxPrompt from '../../components/features/OhpMaxPrompt';
import { useProgramContext } from '../../hooks/useProgramContext';
import type { LiftId, SessionSummary, TmUpdate, Unit } from '../../lib/programs/types';
import { REST_TIMER_DEFAULTS, RestTimerKind, PHASE_LABELS } from '../../lib/constants';
import { availablePlates as platesOf } from '../../lib/plates';
import { walkoutFor, warmupOptions } from '../../lib/warmupSettings';
import { supabase } from '../../lib/supabase';
import { useWorkoutTemplate } from '../../hooks/useWorkoutTemplate';
import { useWeeklyVariationCredit } from '../../hooks/useWeeklyVariationCredit';
import WorkoutSuccessModal from '../../components/features/WorkoutSuccessModal';
import ExerciseSubstitutionModal from '../../components/features/ExerciseSubstitutionModal';
import AccessibleProgressIndicator from '../../components/accessible/AccessibleProgressIndicator';
import RestTimer from '../../components/features/RestTimer';
import WorkoutHeader from './views/WorkoutHeader';
import WorkoutSummaryView from './views/WorkoutSummaryView';
import MainLiftView from './views/MainLiftView';
import AccessoryExerciseView from './views/AccessoryExerciseView';
import { useWorkoutData } from '../../hooks/useWorkoutData';
import { liftNames, liftNamesShort, baseExercises, additionalExercises, ACCESSORY_PCT_OF_TM, getAccessoryWeightMultiplier, getWeakPointSources, applyPhaseToAccessories, formatVariationCreditNote } from '../../lib/exercises';
import { WorkoutDetailPageProps, WorkoutStep, SetInput } from '../../lib/types';
import type { StickingPoint } from '../../lib/supabase';
import Card from '../../components/ui/Card';
import SectionLabel from '../../components/ui/SectionLabel';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';

const IS_UPPER_DAY = (liftType: string) => liftType === 'upper';

// Per-set done states — completing a workout never requires them, but they
// gate what counts toward tonnage/e1RM and the completion screen (an
// unchecked set is still just the prescribed placeholder). Also the trigger
// surface for the rest timer.
interface SetChecks {
  warmup: boolean[];
  main: boolean[];
  accessories: Record<number, boolean[]>;
}

const EMPTY_CHECKS: SetChecks = { warmup: [], main: [], accessories: {} };

export default function WorkoutDetailPage({ liftType, onBack, onNavigateToProgress }: WorkoutDetailPageProps) {
  const { profile, user, refreshProfile } = useAuth();
  const [currentStep, setCurrentStep] = useState<WorkoutStep>('summary');

  const [saving, setSaving] = useState(false);

  const [mainSets, setMainSets] = useState<SetInput[]>([
    { reps: '', weight: '' },
    { reps: '', weight: '' },
    { reps: '', weight: '' },
  ]);
  const [initialMainSetsSet, setInitialMainSetsSet] = useState(false);
  const [rpe, setRpe] = useState<number | null>(null);
  // Warm-up feel ratings and completion — lifted out of MainLiftView (rather
  // than kept as its own local state) so they survive the same remount that
  // the localStorage draft already protects mainSets/setChecks against.
  // Without this, a backgrounded/reloaded tab shows the warm-up circuit as
  // "not done" and the working weight reverts to a range, even though the
  // checks and computed weight are otherwise restored.
  const [set4Feel, setSet4Feel] = useState<WarmupFeel | null>(null);
  const [set5Feel, setSet5Feel] = useState<WarmupFeel | null>(null);
  const [warmupComplete, setWarmupComplete] = useState(false);

  const [accessoryData, setAccessoryData] = useState<{ [key: number]: SetInput[] }>({});
  const [setChecks, setSetChecks] = useState<SetChecks>(EMPTY_CHECKS);
  const [restTimer, setRestTimer] = useState<{ endsAt: number; totalSeconds: number } | null>(null);
  // Cumulative bad-day reduction (0 = none). Nonzero also switches the
  // realization TM update to the Epley path — the per-rep plate bump
  // assumes the AMRAP was done at the standard weight.
  const [badDayDrop, setBadDayDrop] = useState(0);
  // Autosave only after the user actually does something — otherwise the
  // initial prefill would clobber a restorable draft on mount.
  const dirtyRef = useRef(false);
  const draftRef = useRef({
    mainSets, accessoryData, setChecks, badDayDrop,
    exerciseOverrides: {} as Record<number, string>,
    set4Feel: null as WarmupFeel | null,
    set5Feel: null as WarmupFeel | null,
    warmupComplete: false,
    restEndsAt: null as number | null,
  });
  const topCountRef = useRef(1);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [workoutStats, setWorkoutStats] = useState<{
    estimated1RM: number;
    totalTonnage: number;
    topReps: number;
    /** Snapshotted once at completion — computing this live from the current
        profile would shift the moment "Set as Max" saves and refreshes it,
        since the new max becomes the base for a value that adds on top of it. */
    newTrainingMax: number | undefined;
    /** 5/3/1: the training max update already applied after the AMRAP. */
    appliedTrainingMax?: { newTm: number; explanation: string };
  }>({ estimated1RM: 0, totalTonnage: 0, topReps: 0, newTrainingMax: undefined });
  // 5/3/1 AMRAP update kept for a retry when applying it automatically failed.
  const pendingTmUpdateRef = useRef<{ update: TmUpdate; topSet: { weight: number; reps: number } } | null>(null);
  const [completedAccessories, setCompletedAccessories] = useState<{ name: string; setsCompleted: number; reps: string }[]>([]);
  const savedSessionIdRef = useRef<string | null>(null);
  const [showSubstitutionModal, setShowSubstitutionModal] = useState(false);
  const [substitutionTarget, setSubstitutionTarget] = useState<{ exerciseIndex: number; exerciseName: string } | null>(null);
  // Session-only substitutions made via the in-workout "Sub" button — layered
  // on top of the saved template rather than written into it, since that's a
  // separate, deliberate "Edit Exercises" flow (saveTemplate).
  const [exerciseOverrides, setExerciseOverrides] = useState<Record<number, string>>({});
  const [workoutSaveError, setWorkoutSaveError] = useState<string | null>(null);
  const [draftOffer, setDraftOffer] = useState<{
    mainSets: SetInput[];
    accessoryData: { [key: number]: SetInput[] };
    setChecks?: SetChecks;
    badDayDrop?: number;
    exerciseOverrides?: Record<number, string>;
    set4Feel?: WarmupFeel | null;
    set5Feel?: WarmupFeel | null;
    warmupComplete?: boolean;
    savedAt: string;
  } | null>(null);

  const { lastAccessoryData, loading, getLastSetData } = useWorkoutData(user?.id, liftType);

  const [ohpPromptDismissed, setOhpPromptDismissed] = useState(false);
  const [ohpSaving, setOhpSaving] = useState(false);
  const [ohpSaveError, setOhpSaveError] = useState<string | null>(null);

  // The overhead press day needs a max before it can prescribe a top set. Until
  // then it runs like the accessory-only upper day, with a prompt to set one.
  const ohpMissing = liftType === 'ohp' && !hasTrainingMax(profile ?? {}, 'ohp');
  const isUpperDay = IS_UPPER_DAY(liftType) || ohpMissing;
  const programCtx = useProgramContext();
  const currentBlock = programCtx?.currentBlock ?? null;

  const defaultExercises = baseExercises[liftType as keyof typeof baseExercises] ?? baseExercises.upper;

  const liftTypeKey = liftType as 'squat' | 'bench' | 'deadlift' | 'ohp' | 'upper';
  // Cross-day targeting: each day trains the opposite lift's weak points
  // (squat day → deadlift, deadlift day → squat, upper day → bench, bench
  // day → general support only); full-body style moves squat variations to
  // every day draws all three lifts' variations. See getWeakPointSources.
  const splitStyle = profile?.split_style ?? undefined;
  // Variation work trims at most one main set, so a single 3-set variation
  // elsewhere doesn't cut the main lift straight to the 60% floor.
  const maxVariationCredit = 1;
  const daySlots = programCtx?.layout.days.find(d => d.dayId === liftType)?.variationSlots;
  const [primarySource] = getWeakPointSources(liftTypeKey, splitStyle, daySlots);
  const userWeakPoints = primarySource
    ? (profile?.weak_points?.[primarySource.profileLift] as StickingPoint[] | undefined)
    : undefined;

  const {
    exercises: templateExercises,
    loading: templateLoading,
    saving: templateSaving,
    error: templateError,
    saveTemplate,
    resetToDefault,
  } = useWorkoutTemplate(
    user?.id,
    liftTypeKey,
    'standard',
    defaultExercises,
    userWeakPoints,
    splitStyle,
    profile?.weak_points,
    daySlots
  );

  const allAvailableExercises = useMemo(() => [
    ...baseExercises.squat,
    ...baseExercises.bench,
    ...baseExercises.deadlift,
    ...baseExercises.upper,
    ...additionalExercises,
  ].filter((ex, index, self) => index === self.findIndex(e => e.name === ex.name)), []);

  // Phase-adjusted view of the template: identity comes from the saved
  // template, set counts and peaking filters from the phase plan. Render-time
  // only — the raw template is what Edit mode sees and saves. Session-only
  // "Sub" substitutions (exerciseOverrides) are layered on last, swapping in
  // the replacement's own prescribed sets/reps.
  const { exercises: currentExercises, note: phaseNote } = useMemo(() => {
    const phased = applyPhaseToAccessories(templateExercises, currentBlock?.phase, liftType);
    if (Object.keys(exerciseOverrides).length === 0) return phased;
    return {
      ...phased,
      exercises: phased.exercises.map((exercise, index) => {
        const overrideName = exerciseOverrides[index];
        if (!overrideName) return exercise;
        const replacement = allAvailableExercises.find(ex => ex.name === overrideName);
        return replacement ? { ...replacement } : { ...exercise, name: overrideName };
      }),
    };
  },
    [templateExercises, currentBlock?.phase, liftType, exerciseOverrides, allAvailableExercises]
  );

  // Weekly-volume redistribution: barbell variations of THIS lift planned
  // on other days (accumulation/intensification only) shrink today's main
  // prescription — see ACCESSORY_PCT_OF_TM.baseLift and applyVariationCredit.
  const { variationSetsPlanned, contributions: variationContributions } = useWeeklyVariationCredit(
    user?.id,
    liftType,
    currentBlock?.phase,
    profile?.weak_points,
    splitStyle,
    programCtx?.layout.days
  );

  useEffect(() => {
    if (!loading && profile && !initialMainSetsSet && !isUpperDay && currentBlock) {
      const creditPhase = currentBlock.phase === 'accumulation' || currentBlock.phase === 'intensification';
      // Wait for weekly-volume credit to resolve before locking in the set
      // count — otherwise a slow network response could leave the wrong
      // (unreduced) count stuck for the rest of the session.
      if (creditPhase && variationSetsPlanned === undefined) return;

      const max = trainingMaxFor(profile, liftType as LiftId);
      const unit = profile.unit_preference || 'lb';
      const cfg = programCtx && toSetsConfig(programCtx.program.prescribe({
        block: currentBlock, lift: liftType as LiftId, trainingMax: max, unit: unit as Unit, state: profile.program_state, plates: platesOf(profile),
      }));
      if (!cfg) return;

      const numSets = creditPhase
        ? applyVariationCredit(cfg.numSets, variationSetsPlanned ?? 0, maxVariationCredit).numSets
        : cfg.numSets;

      const sets: SetInput[] = Array.from({ length: numSets }, () => ({
        reps: cfg.isAmap ? '' : String(cfg.reps),
        weight: String(cfg.weight),
      }));
      if (cfg.downSets) {
        for (let i = 0; i < cfg.downSets.sets; i++) {
          sets.push({ reps: String(cfg.downSets.reps), weight: String(cfg.downSets.weight) });
        }
      }
      setMainSets(sets);
      setInitialMainSetsSet(true);
    }
  }, [loading, profile, initialMainSetsSet, liftType, isUpperDay, currentBlock, variationSetsPlanned, programCtx]);

  useEffect(() => {
    if (!loading && Object.keys(lastAccessoryData).length > 0 && profile) {
      const initialAccessoryData: { [key: number]: SetInput[] } = {};
      currentExercises.forEach((exercise, index) => {
        // Variations with a %TM prescription (ACCESSORY_PCT_OF_TM) get a
        // suggested-weight placeholder instead — autofilling from history
        // would both contradict the prescription and hide that placeholder.
        if (ACCESSORY_PCT_OF_TM[exercise.name]) return;
        const lastData = lastAccessoryData[exercise.name];
        if (lastData && lastData.length > 0) {
          const mapped = lastData.map(set => ({
            reps: set.reps || '',
            weight: set.weight || '',
          }));
          // History can have more or fewer rows than currently prescribed
          // (template changed, sets added/removed that session). Reconcile
          // to exercise.sets so the input rows match the "N sets of X-Y"
          // label — dropping extras from the front, padding shortfalls at
          // the end.
          const target = exercise.sets;
          initialAccessoryData[index] = mapped.length > target
            ? mapped.slice(mapped.length - target)
            : mapped.length < target
              ? [...mapped, ...Array.from({ length: target - mapped.length }, () => ({ reps: '', weight: '' }))]
              : mapped;
        }
      });
      if (Object.keys(initialAccessoryData).length > 0) {
        setAccessoryData(prev => {
          const merged = { ...initialAccessoryData };
          Object.keys(prev).forEach(key => {
            if (prev[parseInt(key)].some(set => set.reps || set.weight)) {
              merged[parseInt(key)] = prev[parseInt(key)];
            }
          });
          return merged;
        });
      }
    }
  }, [loading, lastAccessoryData, liftType, profile, currentExercises]);

  useEffect(() => {
    if (!user || !profile) return;
    const key = `jt_draft_${user.id}_${liftType}`;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.cycle !== profile.current_cycle || parsed.week !== profile.current_week) {
        localStorage.removeItem(key);
        return;
      }
      const ageMs = Date.now() - new Date(parsed.savedAt).getTime();
      if (ageMs > 7 * 24 * 60 * 60 * 1000) {
        localStorage.removeItem(key);
        return;
      }
      setDraftOffer({
        mainSets: parsed.mainSets, accessoryData: parsed.accessoryData, setChecks: parsed.setChecks, badDayDrop: parsed.badDayDrop,
        exerciseOverrides: parsed.exerciseOverrides,
        set4Feel: parsed.set4Feel, set5Feel: parsed.set5Feel, warmupComplete: parsed.warmupComplete,
        savedAt: parsed.savedAt,
      });
    } catch {
      try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
    }
  }, [user?.id, liftType, profile?.current_cycle, profile?.current_week]);

  // Continuous draft autosave (debounced): inputs and check-offs survive an
  // accidental refresh or navigation. Only runs after first user interaction
  // (dirtyRef) and is cleared on successful workout save.
  // restEndsAt and topCount let the active workout bar on other tabs show the
  // next set and the rest countdown.
  draftRef.current = {
    mainSets, accessoryData, setChecks, badDayDrop, exerciseOverrides, set4Feel, set5Feel, warmupComplete,
    restEndsAt: restTimer?.endsAt ?? null,
  };

  const flushDraft = () => {
    if (!user || !profile || !dirtyRef.current) return;
    try {
      localStorage.setItem(`jt_draft_${user.id}_${liftType}`, JSON.stringify({
        liftType, ...draftRef.current, topCount: topCountRef.current,
        cycle: profile.current_cycle,
        week: profile.current_week,
        savedAt: new Date().toISOString(),
      }));
    } catch { /* storage unavailable */ }
  };

  // Phones can freeze or kill a backgrounded tab's JS well before a 400ms
  // debounce fires — e.g. locking the screen right after checking off a
  // warm-up set — silently dropping whatever hadn't been written yet. Flush
  // synchronously the moment the page is hidden as a safety net.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushDraft);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profile, liftType]);

  useEffect(() => {
    if (!user || !profile || !dirtyRef.current) return;
    const timer = setTimeout(flushDraft, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainSets, accessoryData, setChecks, badDayDrop, exerciseOverrides, set4Feel, set5Feel, warmupComplete, restTimer, user, profile, liftType]);

  // Checking a set off (not un-checking) starts the rest countdown for
  // that set type. Restarting on every check keeps the newest rest active.
  const startRestTimer = (kind: RestTimerKind) => {
    const seconds = REST_TIMER_DEFAULTS[kind];
    setRestTimer({ endsAt: Date.now() + seconds * 1000, totalSeconds: seconds });
  };

  const toggleWarmupCheck = (index: number) => {
    dirtyRef.current = true;
    if (!setChecks.warmup[index]) startRestTimer('warmup');
    setSetChecks(prev => {
      const warmup = [...prev.warmup];
      warmup[index] = !warmup[index];
      return { ...prev, warmup };
    });
  };

  const toggleMainCheck = (index: number) => {
    dirtyRef.current = true;
    if (!setChecks.main[index]) startRestTimer('main');
    setSetChecks(prev => {
      const main = [...prev.main];
      main[index] = !main[index];
      return { ...prev, main };
    });
  };

  const toggleAccessoryCheck = (exerciseIndex: number, setIndex: number) => {
    dirtyRef.current = true;
    if (!setChecks.accessories[exerciseIndex]?.[setIndex]) startRestTimer('accessory');
    setSetChecks(prev => {
      const sets = [...(prev.accessories[exerciseIndex] || [])];
      sets[setIndex] = !sets[setIndex];
      return { ...prev, accessories: { ...prev.accessories, [exerciseIndex]: sets } };
    });
  };

  const restTimerElement = restTimer && (
    <RestTimer
      endsAt={restTimer.endsAt}
      totalSeconds={restTimer.totalSeconds}
      onExtend={(seconds) => setRestTimer(prev => prev && ({ ...prev, endsAt: prev.endsAt + seconds * 1000 }))}
      onDismiss={() => setRestTimer(null)}
    />
  );

  const handleRestoreDraft = () => {
    if (!draftOffer || !user) return;
    setMainSets(draftOffer.mainSets);
    setAccessoryData(draftOffer.accessoryData);
    setSetChecks(draftOffer.setChecks ?? EMPTY_CHECKS);
    setBadDayDrop(draftOffer.badDayDrop ?? 0);
    setExerciseOverrides(draftOffer.exerciseOverrides ?? {});
    setSet4Feel(draftOffer.set4Feel ?? null);
    setSet5Feel(draftOffer.set5Feel ?? null);
    setWarmupComplete(draftOffer.warmupComplete ?? false);
    dirtyRef.current = true;
    try { localStorage.removeItem(`jt_draft_${user.id}_${liftType}`); } catch { /* storage unavailable */ }
    setDraftOffer(null);
  };

  const handleDismissDraft = () => {
    if (!user) return;
    try { localStorage.removeItem(`jt_draft_${user.id}_${liftType}`); } catch { /* storage unavailable */ }
    setDraftOffer(null);
  };

  if (!profile) return null;

  // Wait for the tailored accessory list (saved template or weak-point
  // selection) before painting anything exercise-dependent — otherwise the
  // page briefly shows the untailored defaults and swaps them a beat later.
  if (templateLoading) {
    return (
      <div className="min-h-screen bg-blue-700 dark:bg-blue-900 flex items-center justify-center" role="status" aria-live="polite">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto mb-4" aria-hidden="true"></div>
          <p className="text-white/60">Loading your plan...</p>
        </div>
      </div>
    );
  }

  if (!currentBlock) {
    return (
      <div className="min-h-screen pb-24">
        <div className="bg-white dark:bg-gray-800">
          <PageHeader eyebrow={programCtx?.program.name ?? ''} title={liftNames[liftType] ?? liftType} />
        </div>
        <div className="max-w-md mx-auto px-4 py-6">
          <Card className="p-6">
            <SectionLabel className="mb-1">Program not set up</SectionLabel>
            <p className="text-sm text-gray-700 dark:text-gray-300 mb-4">
              {programCtx?.schedule.adjustments[0] ?? 'Add your program start date and meet date in Profile to get your schedule.'}
            </p>
            <Button variant="ghost" size="sm" onClick={onBack}>← Go back</Button>
          </Card>
        </div>
      </div>
    );
  }

  if (currentBlock?.phase === 'meet_week') {
    return (
      <div className="min-h-screen pb-24">
        <div className="bg-white dark:bg-gray-800">
          <div className="max-w-md mx-auto px-4 pt-8 pb-6">
            <Button variant="ghost" size="sm" onClick={onBack} className="mb-4">← Back</Button>
            <SectionLabel tone="page" className="mb-1">Meet Week</SectionLabel>
            <h1 className="text-h1 text-gray-900 dark:text-gray-100">{liftNames[liftType] ?? liftType}</h1>
          </div>
        </div>
        <div className="max-w-md mx-auto px-4 py-6">
          <Card className="p-6">
            <SectionLabel className="mb-2">Rest Up</SectionLabel>
            <p className="text-sm text-gray-700 dark:text-gray-300 mb-4">
              This is meet week. Keep any movement light and technical — no heavy loading. Save everything for the platform.
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-400">
              When it's meet day, head back to the Home screen to log your attempts.
            </p>
          </Card>
        </div>
      </div>
    );
  }

  const maxes: Record<string, number> = {
    squat: profile.squat_max,
    bench: profile.bench_max,
    deadlift: profile.deadlift_max,
    ohp: trainingMaxFor(profile, 'ohp'),
  };

  const unit = profile.unit_preference || 'lb';
  const availablePlates = unit === 'kg'
    ? (profile.available_plates_kg?.length ? profile.available_plates_kg : DEFAULT_PLATES_KG)
    : (profile.available_plates_lb?.length ? profile.available_plates_lb : DEFAULT_PLATES_LB);

  // Suggested weight for accessories that are barbell variations of a
  // main lift (pause squats, board press, rack pulls, etc.) — the rest of
  // the accessory pool has no %TM basis and gets no suggestion. Scaled down
  // for heavier, lower-rep waves and for deload (see
  // getAccessoryWeightMultiplier) so accessory weight tracks the main lift.
  const getAccessorySuggestion = (exerciseName: string): { low: number; high: number } | null => {
    const mapping = ACCESSORY_PCT_OF_TM[exerciseName];
    if (!mapping) return null;
    const trainingMax = maxes[mapping.baseLift] ?? 0;
    if (trainingMax <= 0) return null;
    const roundTo = getRoundingIncrement(unit);
    const weightMultiplier = getAccessoryWeightMultiplier(currentBlock?.wave, currentBlock?.phase);
    const base = trainingMax * mapping.pct * weightMultiplier;
    // Exact, like every other load (decision 5); low and high stay for the view's shape.
    const weight = Math.round(base / roundTo) * roundTo;
    return { low: weight, high: weight };
  };

  const baseMainConfig: JuggernautSetsConfig | null = isUpperDay || !currentBlock || !programCtx ? null : toSetsConfig(
    programCtx.program.prescribe({
      block: currentBlock, lift: liftType as LiftId, trainingMax: maxes[liftType] ?? 0, unit: unit as Unit,
      state: profile.program_state,
      plates: platesOf(profile),
    })
  );

  const creditPhase = !!currentBlock && (currentBlock.phase === 'accumulation' || currentBlock.phase === 'intensification');
  const variationCreditResult = creditPhase && baseMainConfig
    ? applyVariationCredit(baseMainConfig.numSets, variationSetsPlanned ?? 0, maxVariationCredit)
    : { numSets: baseMainConfig?.numSets ?? 0, reducedBy: 0 };

  const mainConfig: JuggernautSetsConfig | null = baseMainConfig
    ? { ...baseMainConfig, numSets: variationCreditResult.numSets }
    : null;
  topCountRef.current = mainConfig?.numSets ?? 1;

  const mainSetsNote = variationCreditResult.reducedBy > 0
    ? formatVariationCreditNote(variationCreditResult.numSets, variationCreditResult.reducedBy, variationContributions) ?? undefined
    : undefined;

  const mainReps = currentBlock
    ? (currentBlock.phase === 'peaking' ? 1 : currentBlock.wave ?? mainConfig?.reps ?? 5)
    : (profile.current_week === 1 ? 5 : profile.current_week === 2 ? 3 : profile.current_week === 3 ? '5-3-1' : 5);

  // The realization-week new-training-max value lives in workoutStats — it's
  // snapshotted once at completion (see handleComplete) rather than derived
  // live here, since live derivation would shift as soon as maxes[liftType]
  // itself gets updated (e.g. by "Set as Max" saving and refreshing profile).
  const newTrainingMax = workoutStats.newTrainingMax;

  const totalSteps = (isUpperDay ? 0 : 1) + currentExercises.length;

  const getCurrentExercise = () => {
    if (typeof currentStep === 'number') {
      return currentExercises[currentStep];
    }
    return null;
  };

  const getNextExerciseName = () => {
    if (currentStep === 'summary') return isUpperDay ? currentExercises[0]?.name : liftNamesShort[liftType];
    if (currentStep === 'main') return currentExercises[0]?.name ?? null;
    const nextIndex = (currentStep as number) + 1;
    return nextIndex < currentExercises.length ? currentExercises[nextIndex].name : null;
  };

  const handleNext = () => {
    if (currentStep === 'summary') {
      setCurrentStep(isUpperDay ? 0 : 'main');
    } else if (currentStep === 'main') {
      setCurrentStep(0);
    } else if (typeof currentStep === 'number') {
      if (currentStep < currentExercises.length - 1) {
        setCurrentStep(currentStep + 1);
      } else {
        handleComplete();
      }
    }
  };

  const handlePrevious = () => {
    if (currentStep === 'main') {
      setCurrentStep('summary');
    } else if (currentStep === 0) {
      setCurrentStep(isUpperDay ? 'summary' : 'main');
    } else if (typeof currentStep === 'number') {
      setCurrentStep(currentStep - 1);
    }
  };

  const updateMainSet = (index: number, field: 'reps' | 'weight', value: string) => {
    dirtyRef.current = true;
    const newSets = [...mainSets];
    newSets[index][field] = value;
    setMainSets(newSets);
  };

  // Atomic reps+weight(+rpe+vbt) commit from the focused set-logging modal
  const updateMainSetValues = (index: number, reps: string, weight: string, rpe?: string, vbt?: string) => {
    dirtyRef.current = true;
    setMainSets(prev => prev.map((set, i) => (i === index ? { reps, weight, rpe: rpe || undefined, vbt: vbt || undefined } : set)));
  };

  // Rating the top set's RPE prescribes back-off sets (Juggernaut's built-in
  // down-sets scheme) — generate them as real, loggable rows appended after
  // the top set, same as any other main set. Re-rating regenerates the
  // prescription, but only while no back-off row has been checked off yet;
  // once the lifter has started logging, their work is left alone rather
  // than silently replaced.
  const handleRpeSelect = (newRpe: number | null) => {
    dirtyRef.current = true;
    setRpe(newRpe);

    if (currentBlock?.phase !== 'realization') return;
    if (setChecks.main.slice(1).some(Boolean)) return;

    if (newRpe === null) {
      setMainSets(prev => prev.slice(0, 1));
      setSetChecks(prev => ({ ...prev, main: prev.main.slice(0, 1) }));
      return;
    }

    const topWeight = parseFloat(mainSets[0]?.weight || '0');
    if (!topWeight) return;

    const backoff = calculateBackoffSets(topWeight, newRpe, unit);
    const backoffCount = Math.min(backoff.sets, 9);
    const backoffSets: SetInput[] = Array.from({ length: backoffCount }, () => ({
      reps: String(backoff.reps),
      weight: String(backoff.weight),
    }));

    setMainSets(prev => [prev[0], ...backoffSets]);
    setSetChecks(prev => ({ ...prev, main: [prev.main[0] ?? false, ...backoffSets.map(() => false)] }));
  };

  // Add-only: going beyond the prescribed volume is always allowed; removing
  // a prescribed set isn't offered (skip it via the check chip instead). New
  // set takes the most recent set's weight (the prescribed working weight on
  // a standard day; the current down-set weight on a peaking day) with empty
  // reps — the user fills those in via the same focused-logging modal as
  // every other set. Purely additive on the already-settled mainSets array,
  // so it has no interaction with weekly-volume redistribution, which only
  // runs once at initial prescription time.
  const addMainSet = () => {
    if (mainSets.length >= 10) return;
    dirtyRef.current = true;
    setMainSets(prev => {
      if (prev.length >= 10) return prev;
      const lastWeight = prev[prev.length - 1]?.weight || (mainConfig?.weight != null ? String(mainConfig.weight) : '');
      return [...prev, { reps: '', weight: lastWeight }];
    });
  };

  const handleWorkingWeightAdjust = (weight: number) => {
    dirtyRef.current = true;
    // In peaking weeks with down sets, only the top single takes the warm-up
    // adjustment — down-set weights are prescribed independently of feel.
    if (mainConfig?.downSets) {
      setMainSets(prev => prev.map((set, i) => (i === 0 ? { ...set, weight: String(weight) } : set)));
    } else {
      setMainSets(prev => prev.map(set => ({ ...set, weight: String(weight) })));
    }
  };

  const handleSet4Feel = (feel: WarmupFeel | null) => {
    dirtyRef.current = true;
    setSet4Feel(feel);
  };

  const handleSet5Feel = (feel: WarmupFeel | null) => {
    dirtyRef.current = true;
    setSet5Feel(feel);
  };

  const handleWarmupCompleteChange = (complete: boolean) => {
    dirtyRef.current = true;
    setWarmupComplete(complete);
  };

  // One-tap bad-day reduction: scales every not-yet-checked-off main set by
  // the given fraction (so peaking down sets scale correctly too) and
  // plate-rounds. Checked sets keep the weight they were done at.
  const handleBadDayDrop = (dropPct: number) => {
    dirtyRef.current = true;
    const roundTo = getRoundingIncrement(unit);
    setMainSets(prev => prev.map((set, i) => {
      if (setChecks.main[i]) return set;
      const current = parseFloat(set.weight);
      if (!current || current <= 0) return set;
      const reduced = Math.round(current * (1 - dropPct) / roundTo) * roundTo;
      return { ...set, weight: String(Math.max(reduced, roundTo)) };
    }));
    setBadDayDrop(prev => 1 - (1 - prev) * (1 - dropPct));
  };

  const emptyAccessorySets = (exerciseIndex: number) =>
    Array(currentExercises[exerciseIndex]?.sets ?? 3).fill(null).map(() => ({ reps: '', weight: '' }));

  const updateAccessorySet = (exerciseIndex: number, setIndex: number, field: 'reps' | 'weight', value: string) => {
    // These inputs support typing directly (not just steppers), so an
    // invalid or negative keystroke is dropped here rather than committed —
    // the DB also has a floor now (see the CHECK-constraints migration),
    // but this is what stops a stray "-" from ever reaching that far.
    if (value !== '') {
      const parsed = parseFloat(value);
      if (isNaN(parsed) || parsed < 0) return;
    }
    dirtyRef.current = true;
    const exerciseSets = accessoryData[exerciseIndex] || emptyAccessorySets(exerciseIndex);
    const newSets = [...exerciseSets];
    newSets[setIndex] = { ...newSets[setIndex], [field]: value };
    setAccessoryData({ ...accessoryData, [exerciseIndex]: newSets });
  };

  const addAccessorySet = (exerciseIndex: number) => {
    dirtyRef.current = true;
    const exerciseSets = accessoryData[exerciseIndex] || emptyAccessorySets(exerciseIndex);
    setAccessoryData({ ...accessoryData, [exerciseIndex]: [...exerciseSets, { reps: '', weight: '' }] });
  };

  const removeAccessorySet = (exerciseIndex: number, setIndex: number) => {
    dirtyRef.current = true;
    const exerciseSets = accessoryData[exerciseIndex] || emptyAccessorySets(exerciseIndex);
    if (exerciseSets.length <= 1) return;
    setAccessoryData({ ...accessoryData, [exerciseIndex]: exerciseSets.filter((_, idx) => idx !== setIndex) });
    // Keep check indices aligned with the surviving sets
    setSetChecks(prev => {
      const checks = prev.accessories[exerciseIndex];
      if (!checks) return prev;
      return {
        ...prev,
        accessories: { ...prev.accessories, [exerciseIndex]: checks.filter((_, idx) => idx !== setIndex) },
      };
    });
  };

  // Only checked-off sets count toward tonnage — mainSets/accessoryData are
  // pre-filled with the prescription before the lifter does anything, so an
  // unchecked set is still just a placeholder, not completed work.
  const calculateTotalTonnage = () => {
    let tonnage = 0;
    mainSets.forEach((set, i) => {
      if (!setChecks.main[i]) return;
      tonnage += (parseFloat(set.weight) || 0) * (parseInt(set.reps) || 0);
    });
    Object.entries(accessoryData).forEach(([exerciseIndex, sets]) => {
      const checks = setChecks.accessories[parseInt(exerciseIndex)] ?? [];
      sets.forEach((set, i) => {
        if (!checks[i]) return;
        tonnage += (parseFloat(set.weight) || 0) * (parseInt(set.reps) || 0);
      });
    });
    return tonnage;
  };

  // This lift's sessions from the wave being closed (cycle and week count the
  // wave), for the 5/3/1 rule that looks at back-offs dropping off on set one.
  const loadWaveHistory = async (): Promise<SessionSummary[]> => {
    if (!user || !profile) return [];
    let query = supabase
      .from('workout_sessions')
      .select('phase, main_sets_data')
      .eq('user_id', user.id)
      .eq('lift_type', liftType)
      .eq('cycle', profile.current_cycle)
      .eq('is_1rm_test', false)
      .order('completed_at', { ascending: true });
    if (profile.program_restarted_at) query = query.gte('completed_at', profile.program_restarted_at);
    const { data, error } = await query;
    if (error || !data) return [];
    type SavedSet = { reps: string; weight: string; kind?: SessionSummary['mainSets'][number]['kind']; checked?: boolean };
    return data
      .filter(row => row.phase && Array.isArray(row.main_sets_data))
      .map(row => ({
        phase: row.phase as SessionSummary['phase'],
        // Sets saved unchecked were prescribed but not done (older rows have no flag).
        mainSets: (row.main_sets_data as SavedSet[])
          .filter(s => s.checked !== false)
          .map(s => ({ weight: parseFloat(s.weight) || 0, reps: parseInt(s.reps) || 0, kind: s.kind })),
      }));
  };

  const handleComplete = async () => {
    if (!user) return;

    setSaving(true);
    setWorkoutSaveError(null);

    const draftKey = `jt_draft_${user.id}_${liftType}`;
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        liftType, mainSets, accessoryData, setChecks,
        cycle: profile.current_cycle,
        week: profile.current_week,
        savedAt: new Date().toISOString(),
      }));
    } catch { /* storage unavailable — proceed anyway */ }

    try {
      let sessionId = savedSessionIdRef.current;

      if (!sessionId) {
        // Heaviest set, not last — peaking weeks put the top single first
        // with lighter down sets after it. Ties keep the last occurrence,
        // matching the old last-element behavior in uniform phases. Only
        // checked-off sets are eligible — an unchecked set is still just
        // the prescribed placeholder, not something the lifter actually did.
        const checkedMainSets = mainSets.filter((_, i) => setChecks.main[i]);
        const topSet = checkedMainSets.reduce(
          (best, set) => ((parseFloat(set.weight) || 0) >= (parseFloat(best.weight) || 0) ? set : best),
          checkedMainSets[0] ?? { reps: '', weight: '' }
        );
        const topWeight = parseFloat(topSet.weight);
        const topReps = parseInt(topSet.reps);
        const totalTonnage = calculateTotalTonnage();
        const calculated1RM = topWeight && topReps ? calculateOneRepMax(topWeight, topReps) : 0;

        const sessionPayload: Record<string, unknown> = {
          user_id: user.id,
          lift_type: liftType,
          cycle: profile.current_cycle,
          week: profile.current_week,
          weight_lifted: topWeight || 0,
          reps_performed: topReps || 0,
          calculated_1rm: calculated1RM,
          ...sessionProgramFields(profile, liftType),
        };

        if (currentBlock) {
          sessionPayload.wave = currentBlock.wave;
          sessionPayload.phase = currentBlock.phase;
        }
        if (rpe !== null) {
          sessionPayload.rpe = rpe;
        }
        // Per-set weight/reps/RPE/VBT — only workout_sessions.weight_lifted
        // above (the top set) is otherwise queryable; this is what lets the
        // optional per-set RPE/VBT survive past the localStorage draft.
        // Upper days never touch the 'main' step, so mainSets stays at its
        // untouched default there — skip saving it.
        // Each set is tagged top or back-off, and whether it was checked off,
        // so the back-off rules know which set was the first back-off.
        if (!isUpperDay && mainSets.some(set => set.reps || set.weight)) {
          const topCount = mainConfig?.numSets ?? 1;
          sessionPayload.main_sets_data = mainSets.map((set, i) => ({
            ...set,
            kind: i < topCount ? 'top' : 'backoff',
            checked: !!setChecks.main[i],
          }));
        }

        const { data: sessionData, error: sessionError } = await supabase
          .from('workout_sessions')
          .insert(sessionPayload)
          .select()
          .single();

        if (sessionError) throw sessionError;

        sessionId = sessionData.id;
        savedSessionIdRef.current = sessionId;

        // Snapshotted now, from the training max as it stood walking into this
        // set — not read live later, or "Set as Max" saving it would shift
        // the base this adds on top of on the very next render.
        const isFiveThreeOne = programCtx?.program.id === 'five_three_one';
        // This lift's sessions this wave, including the one just saved.
        const waveHistory = isFiveThreeOne ? await loadWaveHistory() : undefined;

        // 5/3/1 back-off load offsets, rebuilt from this wave's sessions.
        if (isFiveThreeOne && currentBlock && waveHistory) {
          const next = backoffStateFromHistory(waveHistory, currentBlock.cycleIndex);
          const { error: stateError } = await supabase
            .from('user_profiles')
            .update({ program_state: withBackoffState(profile.program_state, liftType as LiftId, next) })
            .eq('id', user.id);
          // Not worth failing the save over: the next session rebuilds it.
          if (stateError) console.warn('Failed to save back-off state:', stateError);
        }

        let newTrainingMax: number | undefined;
        let appliedTrainingMax: { newTm: number; explanation: string } | undefined;
        if (mainConfig?.isAmap && currentBlock && programCtx) {
          const amrap = { weight: topWeight || 0, reps: topReps || 0 };
          if (badDayDrop > 0) {
            newTrainingMax = calculated1RM > 0 ? calculateTrainingMax(calculated1RM) : undefined;
          } else {
            const update = programCtx.program.updateTrainingMax({
              lift: liftType as LiftId,
              currentTm: maxes[liftType] ?? 0,
              block: currentBlock,
              topSet: amrap,
              history: waveHistory,
              unit: unit as Unit,
            });
            if (update && isFiveThreeOne) {
              // 5/3/1 applies the update itself and records it. "Set as max"
              // only comes back, as a retry, when that fails.
              pendingTmUpdateRef.current = { update, topSet: amrap };
              try {
                await recordTrainingMaxChange({ lift: liftType as LiftId, update, topSet: amrap, cycleIndex: currentBlock.cycleIndex });
                appliedTrainingMax = { newTm: update.newTm, explanation: update.explanation };
              } catch (tmError) {
                console.error('Failed to apply training max update:', tmError);
                newTrainingMax = update.newTm;
              }
            } else {
              newTrainingMax = update?.newTm;
            }
          }
        }

        setWorkoutStats({ estimated1RM: calculated1RM, totalTonnage, topReps: topReps || 0, newTrainingMax, appliedTrainingMax });
      }

      const completedAccessoryEntries = Object.entries(accessoryData)
        .filter(([, sets]) => sets.some(set => set.reps || set.weight));

      const accessoryInserts = completedAccessoryEntries.map(([exerciseIndex, sets]) => ({
        workout_session_id: sessionId,
        exercise_name: currentExercises[parseInt(exerciseIndex)].name,
        exercise_order: parseInt(exerciseIndex),
        sets_data: sets,
      }));

      if (accessoryInserts.length > 0) {
        // Delete before insert: idempotent on retry, no-op on first call.
        await supabase.from('accessory_exercises').delete().eq('workout_session_id', sessionId);
        const { error: accessoryError } = await supabase
          .from('accessory_exercises')
          .insert(accessoryInserts);
        if (accessoryError) throw accessoryError;
      }

      // The completion screen counts only checked-off sets — accessoryInserts
      // above still persists every set with data (the attempt history), but
      // "completed" on the summary should mean actually done, not just typed.
      setCompletedAccessories(completedAccessoryEntries
        .map(([exerciseIndex, sets]) => {
          const checks = setChecks.accessories[parseInt(exerciseIndex)] ?? [];
          const completedSets = sets.filter((set, i) => checks[i] && (set.reps || set.weight));
          return {
            name: currentExercises[parseInt(exerciseIndex)].name,
            setsCompleted: completedSets.length,
            reps: completedSets.find(set => set.reps)?.reps ?? '',
          };
        })
        .filter(entry => entry.setsCompleted > 0));

      try { localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
      setShowSuccessModal(true);
    } catch (error) {
      console.error('Failed to save workout:', error);
      setWorkoutSaveError(
        savedSessionIdRef.current
          ? 'Session logged, but accessories failed to save. Tap "Try again" to retry.'
          : 'Workout not saved. Your sets are still here — tap "Try again" when ready.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSuccessClose = async () => {
    setShowSuccessModal(false);
    await refreshProfile();
    onNavigateToProgress();
  };

  // Saves an estimated max as a pair (tested max + 90% training max), which is
  // also how a real OHP max is told apart from the old placeholder value.
  const handleSaveOhpMax = async (estimate: MaxEstimate) => {
    if (!user) return;
    setOhpSaving(true);
    setOhpSaveError(null);
    const { error } = await supabase
      .from('user_profiles')
      .update({
        ohp_max: estimate.trainingMax,
        ohp_tested_max: estimate.estimated1RM,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);
    if (error) {
      setOhpSaveError('Could not save your max. Please try again.');
    } else {
      await recordManualTrainingMax({
        userId: user.id, lift: 'ohp', previousTm: profile ? trainingMaxFor(profile, 'ohp') : 0, newTm: estimate.trainingMax,
      });
      await refreshProfile();
    }
    setOhpSaving(false);
  };

  const handleSetAsMax = async () => {
    if (!user || !profile || newTrainingMax == null) return;
    const fieldMap: Record<string, string> = {
      squat: 'squat_max',
      bench: 'bench_max',
      deadlift: 'deadlift_max',
      ohp: 'ohp_max',
    };
    const field = fieldMap[liftType];
    if (!field) return;
    // 5/3/1: retry the automatic update, which also records the change.
    const pending = pendingTmUpdateRef.current;
    if (programCtx?.program.id === 'five_three_one' && pending) {
      await recordTrainingMaxChange({ lift: liftType as LiftId, update: pending.update, topSet: pending.topSet, cycleIndex: currentBlock?.cycleIndex });
      await refreshProfile();
      return;
    }
    const newMax = newTrainingMax;
    const { error } = await supabase
      .from('user_profiles')
      .update({ [field]: newMax, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (!error) {
      const lift = liftType as LiftId;
      await recordManualTrainingMax({ userId: user.id, lift, previousTm: trainingMaxFor(profile, lift), newTm: newMax });
    }
    await refreshProfile();
  };

  const handleOpenSubstitution = (exerciseIndex: number) => {
    const currentExercise = currentExercises[exerciseIndex];
    setSubstitutionTarget({ exerciseIndex, exerciseName: currentExercise.name });
    setShowSubstitutionModal(true);
  };

  // The replacement has its own prescribed sets/reps, and any weight/reps
  // already typed or checked off belong to the exercise being replaced — so
  // both get cleared rather than carried over onto the new exercise.
  const handleConfirmSubstitution = (newExerciseName: string) => {
    if (!substitutionTarget) return;
    const { exerciseIndex } = substitutionTarget;
    dirtyRef.current = true;
    setExerciseOverrides(prev => ({ ...prev, [exerciseIndex]: newExerciseName }));
    setAccessoryData(prev => {
      const next = { ...prev };
      delete next[exerciseIndex];
      return next;
    });
    setSetChecks(prev => {
      const accessories = { ...prev.accessories };
      delete accessories[exerciseIndex];
      return { ...prev, accessories };
    });
  };

  const headerProps = {
    liftName: liftNames[liftType] ?? liftType,
    waveLabel: currentBlock && programCtx ? programCtx.program.waveLabel(currentBlock) : undefined,
    phase: currentBlock?.phase,
    peakWeek: currentBlock?.peakWeek,
    totalPeakWeeks: currentBlock?.totalPeakWeeks,
    peakingNote: currentBlock?.phase === 'peaking'
      ? getPeakingWeekNote(currentBlock.peakWeek ?? 1, currentBlock.totalPeakWeeks ?? 3, liftType)
      : undefined,
    week: currentBlock ? undefined : profile.current_week,
    cycle: currentBlock ? undefined : profile.current_cycle,
    onBack,
  };

  if (currentStep === 'summary') {
    return (
      <div className="min-h-screen pb-24">
        <div className="bg-white dark:bg-gray-800">
          <WorkoutHeader {...headerProps} />
        </div>
        <div className="animate-enter">
        {draftOffer && (
          <div className="max-w-md mx-auto px-4 pt-4">
            <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-400 rounded-xl p-4">
              <SectionLabel className="mb-1">Unsaved session found</SectionLabel>
              <p className="text-xs text-gray-600 dark:text-gray-300 mb-3">
                Your last workout was interrupted. Restore your sets to try again.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={handleDismissDraft}>
                  Start Fresh
                </Button>
                <Button size="sm" className="flex-1" onClick={handleRestoreDraft}>
                  Restore Sets
                </Button>
              </div>
            </div>
          </div>
        )}
        {ohpMissing && !ohpPromptDismissed && (
          <OhpMaxPrompt
            unit={profile.unit_preference || 'lb'}
            saving={ohpSaving}
            error={ohpSaveError}
            onSave={handleSaveOhpMax}
            onDismiss={() => setOhpPromptDismissed(true)}
          />
        )}
        <WorkoutSummaryView
          mainConfig={mainConfig}
          exercises={currentExercises}
          editExercises={templateExercises}
          phaseNote={phaseNote}
          mainSetsNote={mainSetsNote}
          onStartWorkout={handleNext}
          unitPreference={profile.unit_preference || 'lb'}
          waveLabel={currentBlock && programCtx ? programCtx.program.waveLabel(currentBlock) : undefined}
          phase={currentBlock?.phase}
          onSaveExercises={saveTemplate}
          onResetExercises={() => resetToDefault(defaultExercises)}
          availableExercises={allAvailableExercises}
          isSaving={templateSaving}
          saveError={templateError}
        />
        </div>
      </div>
    );
  }

  const nextExercise = getNextExerciseName();
  const progressCurrent = currentStep === 'main'
    ? 1
    : (currentStep as number) + (isUpperDay ? 1 : 2);

  if (currentStep === 'main') {
    return (
      <div className="min-h-screen pb-24">
        <div className="bg-white dark:bg-gray-800">
          <WorkoutHeader {...headerProps} />
          <div className="max-w-md mx-auto px-4 pb-4">
            <AccessibleProgressIndicator current={1} total={totalSteps} label="Workout progress" variant="bar" />
          </div>
        </div>
        {draftOffer && (
          <div className="max-w-md mx-auto px-4 pt-4">
            <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-400 rounded-xl p-4 mb-0">
              <SectionLabel className="mb-1">Unsaved session found</SectionLabel>
              <p className="text-xs text-gray-600 dark:text-gray-300 mb-3">
                Your last workout was interrupted. Restore your sets to try again.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={handleDismissDraft}>
                  Start Fresh
                </Button>
                <Button size="sm" className="flex-1" onClick={handleRestoreDraft}>
                  Restore Sets
                </Button>
              </div>
            </div>
          </div>
        )}
        <div className="animate-slide-right">
          <MainLiftView
            liftName={liftNames[liftType] ?? liftType}
            liftType={liftType}
            mainSets={mainSets}
            mainReps={mainReps}
            unitPreference={profile.unit_preference || 'lb'}
            lastSetData={getLastSetData('main')}
            phase={currentBlock?.phase}
            baseWeight={mainConfig?.weight}
            warmupChecks={setChecks.warmup}
            onToggleWarmupCheck={toggleWarmupCheck}
            setChecks={setChecks.main}
            onToggleSetCheck={toggleMainCheck}
            badDayDrop={badDayDrop}
            onBadDayDrop={handleBadDayDrop}
            availablePlates={availablePlates}
            warmupOptions={warmupOptions(profile, profile.unit_preference || 'lb', liftType)}
            walkout={walkoutFor(profile, mainConfig?.weight ?? 0, profile.unit_preference || 'lb', liftType, currentBlock?.phase === 'deload')}
            onUpdateSet={updateMainSet}
            onUpdateSetValues={updateMainSetValues}
            onAddSet={addMainSet}
            onRpeChange={handleRpeSelect}
            onWorkingWeightAdjust={handleWorkingWeightAdjust}
            set4Feel={set4Feel}
            set5Feel={set5Feel}
            onSet4FeelChange={handleSet4Feel}
            onSet5FeelChange={handleSet5Feel}
            warmupComplete={warmupComplete}
            onWarmupCompleteChange={handleWarmupCompleteChange}
            onNext={handleNext}
            nextExerciseName={nextExercise}
          />
        </div>
        {restTimerElement}
      </div>
    );
  }

  const currentExercise = getCurrentExercise();
  if (!currentExercise) return null;

  const exerciseIndex = currentStep as number;
  const exerciseSets = accessoryData[exerciseIndex] || Array(currentExercise.sets).fill(null).map(() => ({ reps: '', weight: '' }));

  return (
    <div className="min-h-screen pb-24">
      <div className="bg-white dark:bg-gray-800">
        <WorkoutHeader {...headerProps} />
        <div className="max-w-md mx-auto px-4 pb-4">
          <AccessibleProgressIndicator current={progressCurrent} total={totalSteps} label="Workout progress" variant="bar" />
        </div>
      </div>

      {workoutSaveError && (
        <div className="max-w-md mx-auto px-4 pt-4" role="alert">
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-xl p-4">
            <p className="text-sm font-medium text-red-800 dark:text-red-300 mb-3">{workoutSaveError}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleComplete}
              disabled={saving}
            >
              {saving ? 'Retrying...' : 'Try again'}
            </Button>
          </div>
        </div>
      )}

      <div className="animate-slide-right">
        <AccessoryExerciseView
          exercise={currentExercise}
          exerciseSets={exerciseSets}
          unitPreference={profile.unit_preference || 'lb'}
          lastSetData={getLastSetData(currentExercise.name)}
          suggestedWeight={getAccessorySuggestion(currentExercise.name)}
          setChecks={setChecks.accessories[exerciseIndex]}
          onToggleSetCheck={(index) => toggleAccessoryCheck(exerciseIndex, index)}
          onUpdateSet={(index, field, value) => updateAccessorySet(exerciseIndex, index, field, value)}
          onAddSet={() => addAccessorySet(exerciseIndex)}
          onRemoveSet={(index) => removeAccessorySet(exerciseIndex, index)}
          onSubstitute={() => handleOpenSubstitution(exerciseIndex)}
          onPrevious={handlePrevious}
          onNext={handleNext}
          nextExerciseName={nextExercise}
          saving={saving}
        />
      </div>

      {showSuccessModal && (
        <WorkoutSuccessModal
          liftName={liftNames[liftType] ?? liftType}
          isAccessoryOnly={isUpperDay}
          estimated1RM={workoutStats.estimated1RM}
          totalTonnage={workoutStats.totalTonnage}
          completedAccessories={completedAccessories}
          waveLabel={currentBlock ? [programCtx?.program.waveLabel(currentBlock), PHASE_LABELS[currentBlock.phase]].filter(Boolean).join(' — ') : undefined}
          unitPreference={profile?.unit_preference || 'lb'}
          onClose={handleSuccessClose}
          onSetAsMax={!isUpperDay && newTrainingMax != null ? handleSetAsMax : undefined}
          newTrainingMax={newTrainingMax}
          appliedTrainingMax={workoutStats.appliedTrainingMax}
        />
      )}
      {showSubstitutionModal && substitutionTarget && (
        <ExerciseSubstitutionModal
          isOpen={showSubstitutionModal}
          onClose={() => setShowSubstitutionModal(false)}
          currentExercise={substitutionTarget.exerciseName}
          onSubstitute={handleConfirmSubstitution}
          availableExercises={allAvailableExercises}
        />
      )}
      {restTimerElement}
    </div>
  );
}

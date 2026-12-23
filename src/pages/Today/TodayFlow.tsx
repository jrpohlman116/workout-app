import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useProgramContext } from '../../hooks/useProgramContext';
import { useTodayReadiness } from '../../hooks/useTodayReadiness';
import { useDayAccessories } from '../../hooks/useDayAccessories';
import { useWakeLock } from '../../hooks/useWakeLock';
import { trainingMaxesForWave } from '../../lib/programs/tmTiming';
import { useTrainingMaxChanges } from '../../hooks/useTrainingMaxChanges';
import TmHistoryError from '../../components/features/TmHistoryError';
import { loadIncrement } from '../../lib/programs/shared/rounding';
import { WAVE_ORDER } from '../../lib/programs/fiveThreeOne/engine';
import { EMPTY_BACKOFF_STATE, nextBackoffState, type BackoffLiftState } from '../../lib/programs/backoffs';
import type { Unit } from '../../lib/programs/types';
import { calculateWarmupSets } from '../../lib/calculations';
import { availablePlates } from '../../lib/plates';
import { REST_TIMER_DEFAULTS } from '../../lib/constants';
import { additionalExercises, baseExercises, liftNames } from '../../lib/exercises';
import { sessionLimits } from '../../lib/readiness/effects';
import { effectiveState, overrideFor } from '../../lib/readiness/override';
import { saveOverride } from '../../lib/readiness/store';
import { loadIntegrations, type Integration } from '../../lib/integrations';
import type { ReadinessState } from '../../lib/readiness/types';
import AccessibleModal from '../../components/accessible/AccessibleModal';
import { readLastTime, readWarmupDisplay, saveLastTime } from '../../lib/today/prefs';
import { buildTodayPlan, explainWeight, platesPerSide, type TimeAvailable } from '../../lib/today/plan';
import { initialSession, sessionReducer, toDraft, type TodaySession } from '../../lib/today/session';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import RadioCards from '../../components/ui/RadioCards';
import SetRow from '../../components/today/SetRow';
import RestCard from '../../components/today/RestCard';
import { EditSetSheet, ReadinessSheet, WhyWeightSheet } from '../../components/today/Sheets';
import WarmupCard from '../../components/today/WarmupCard';
import { barWeightFor, walkoutFor, warmupOptions } from '../../lib/warmupSettings';
import AccessoriesStep from './AccessoriesStep';
import SessionDone from './SessionDone';
import { buildSessionRows, saveTodaySession, type SaveResult } from '../../lib/today/save';
import { recordTrainingMaxChange } from '../../lib/programs/tmChanges';

/** What the readiness card says the day is, for the state it runs at. */
const STATE_HEADLINE: Record<ReadinessState, string> = {
  green: 'Train as written',
  yellow: 'Lighter day',
  red: 'Recovery day',
};

const TIMES: { value: TimeAvailable; title: string }[] = [
  { value: 30, title: '30 min' },
  { value: 45, title: '45 min' },
  { value: 60, title: '60+ min' },
];

const CATALOG = [
  ...baseExercises.squat, ...baseExercises.bench, ...baseExercises.deadlift, ...baseExercises.upper, ...additionalExercises,
].filter((ex, i, all) => i === all.findIndex(e => e.name === ex.name));

type EditTarget = { kind: 'top' } | { kind: 'backoff'; index: number; current: boolean };

/**
 * The new Today session: before session, top set, back-offs. Pages compute
 * nothing: loads come from buildTodayPlan, set rules from sessionReducer.
 */
export default function TodayFlow({ lift, onOpenProgress, onDone }: { lift: string; onOpenProgress: () => void; onDone: () => void }) {
  const { user, profile, refreshProfile } = useAuth();
  const programCtx = useProgramContext();
  const readiness = useTodayReadiness(user?.id);
  const [integrations, setIntegrations] = useState<Integration[] | null>(null);
  useEffect(() => {
    if (user) loadIntegrations(user.id).then(setIntegrations).catch(() => setIntegrations(null));
  }, [user]);
  const { accessories } = useDayAccessories(lift);
  const unit = (profile?.unit_preference || 'lb') as Unit;
  const draftKey = user ? `jt_draft_${user.id}_${lift}` : null;

  const [session, dispatch] = useReducer(sessionReducer, undefined, () => initialSession(readLastTime(profile)));
  const restored = useRef(false);
  const [sheet, setSheet] = useState<'readiness' | 'why' | null>(null);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // undefined: no choice made here yet, so use the stored day.
  const [overrideChoice, setOverrideChoice] = useState<ReadinessState | null | undefined>(undefined);
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Restore a session in progress for this lift and week.
  useEffect(() => {
    if (restored.current || !draftKey || !profile) return;
    restored.current = true;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
      if (draft?.flow === 'today' && draft.cycle === profile.current_cycle && draft.week === profile.current_week && draft.session) {
        dispatch({ type: 'restore', session: draft.session as TodaySession });
      }
    } catch { /* ignore a broken draft */ }
  }, [draftKey, profile]);

  const block = programCtx?.currentBlock ?? null;
  const day = programCtx?.layout.days.find(d => d.dayId === lift) ?? null;
  // The state today's session runs at: the lifter's choice, else the suggestion.
  const suggested = readiness?.state ?? 'green';
  const state: ReadinessState = overrideChoice !== undefined ? overrideChoice ?? suggested : effectiveState(readiness);
  const overridden = !!readiness && state !== suggested;
  const chooseState = (chosen: ReadinessState) => {
    if (!readiness || !user) return;
    const next = overrideFor(readiness, chosen);
    setOverrideChoice(next);
    saveOverride(user.id, next).catch(error => console.warn('Failed to save readiness override:', error));
  };

  // Cancelling throws away the sets logged so far; nothing was saved yet.
  const cancelSession = () => {
    try { if (draftKey) localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
    dispatch({ type: 'restore', session: initialSession(session.time) });
    setConfirmCancel(false);
    onDone();
  };
  const { changes: tmChanges, failed: tmFailed, retry: retryTm } = useTrainingMaxChanges();
  // Each wave runs on its own max, even after its AMRAP has set the next one.
  const trainingMaxes = useMemo(
    () => (profile && tmChanges ? trainingMaxesForWave(profile, tmChanges, block?.cycleIndex) : null),
    [profile, tmChanges, block],
  );

  const plan = useMemo(() => (programCtx && block && day && profile && trainingMaxes
    ? buildTodayPlan({
        program: programCtx.program, day, block, trainingMaxes, unit, state: profile.program_state, plates: availablePlates(profile),
        readiness: state, time: session.time,
        accessories: accessories.map(a => ({ name: a.name, sets: a.sets, reps: a.reps })),
      })
    : null), [programCtx, block, day, profile, trainingMaxes, unit, state, session.time, accessories]);

  const inSession = session.stage !== 'before';
  useWakeLock(inSession);

  const [display] = useState(() => readWarmupDisplay(profile));
  const [warmupOpen, setWarmupOpen] = useState(display === 'open');
  // Ticks while a rest runs, for the warm-up card's inline countdown.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (session.restEndsAt == null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [session.restEndsAt]);

  // Autosave in the shape the workout bar reads.
  useEffect(() => {
    // Once saved, the session is over: no draft, so the workout bar goes away.
    if (!draftKey || !profile || !plan || !inSession || saved) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(toDraft(session, {
        liftType: lift,
        plannedTop: plan.top ? { weight: plan.top.weight, reps: plan.top.reps } : null,
        plannedBackoff: plan.backoff ? { weight: plan.backoff.weight, reps: plan.backoff.reps } : null,
        cycle: profile.current_cycle, week: profile.current_week, now: Date.now(),
      })));
    } catch { /* storage unavailable */ }
  }, [session, draftKey, profile, plan, inSession, lift, saved]);

  if (tmFailed) {
    return <div className="max-w-md mx-auto px-4 py-6"><TmHistoryError onRetry={retryTm} /></div>;
  }

  if (!profile || !programCtx || !block || !day || !plan || !plan.lift) {
    return <div className="max-w-md mx-auto px-4 py-6 text-white" role="status">Loading today's session…</div>;
  }

  const liftLift = plan.lift;
  const name = liftNames[liftLift] ?? liftLift;
  const plates = availablePlates(profile);
  const bar = barWeightFor(profile, unit);
  const platesFor = (w: number) => platesPerSide(w, bar, plates);
  const phaseIndex = WAVE_ORDER.indexOf(block.phase as typeof WAVE_ORDER[number]);
  const weekLabel = phaseIndex >= 0 ? `Week ${phaseIndex + 1}` : programCtx.program.weekLabel(block);
  const eyebrow = programCtx.program.weekLabel(block);
  const top = plan.top;
  const backoff = plan.backoff;
  const restSeconds = REST_TIMER_DEFAULTS.main;

  const pctLabel = top?.pct != null && !plan.topSetOnly ? ` · ${Math.round(top.pct * 1000) / 10}% of training max` : '';

  const header = (
    <div className="bg-white dark:bg-gray-900 px-4 pt-5 pb-4">
      <div className="max-w-md mx-auto">
        <p className="text-xs font-semibold text-gray-400 tracking-wide">{eyebrow}</p>
        <h1 className="text-4xl font-black text-gray-900 dark:text-gray-100 leading-tight">
          {session.stage === 'before' ? `${day.label} day` : name}
        </h1>
      </div>
    </div>
  );

  // ---------- Before session ----------
  if (session.stage === 'before') {
    const yellowOrTime = plan.limits.limitedBy === 'both' || (state !== 'green' && plan.limits.limitedBy === 'time');
    return (
      <div className="min-h-screen pb-24">
        {header}
        <div className="max-w-md mx-auto px-4 py-6 space-y-4">
          <Card className="p-5 space-y-4">
            {readiness && (
              <p className="flex items-baseline gap-1">
                <span className="sr-only">Readiness score {readiness.score} out of 100</span>
                <span aria-hidden="true" className="text-display-hero tabular-nums text-blue-800 dark:text-blue-300">{readiness.score}</span>
                <span aria-hidden="true" className="text-body-lg leading-[1.625rem] text-gray-700 dark:text-gray-300">/100</span>
              </p>
            )}
            <div className="space-y-1">
              <h2 className="text-h2 text-gray-900 dark:text-gray-100">{STATE_HEADLINE[state]}</h2>
              <p className="text-body-sm leading-5 text-gray-500 dark:text-gray-400">{readiness?.inputs.reason ?? 'Readiness is unavailable right now, so train as written.'}</p>
              {overridden && (
                <p className="text-body-sm leading-5 text-gray-500 dark:text-gray-400">You chose {state} over the suggested {suggested}.</p>
              )}
            </div>
            {readiness && (
              <Button size="sm" onClick={() => setSheet('readiness')}>Change today’s plan</Button>
            )}
            <h3 id="time-label" className="text-sm font-semibold text-gray-700 dark:text-gray-300">Time available</h3>
            <RadioCards<TimeAvailable>
              layout="segmented"
              labelId="time-label"
              value={session.time}
              onSelect={time => dispatch({ type: 'setTime', time })}
              options={TIMES}
            />
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-h3 text-gray-900 dark:text-gray-100">Today's plan</h2>
              <span className="text-xs text-gray-400">~{plan.minutes} min</span>
            </div>
            <ul className="space-y-3">
              {top && (
                <PlanRow title="Top set" detail={`${name} · ${top.weight} ${unit} × ${top.reps}${top.isAmrap ? '+' : ''}${plan.topSetOnly ? ' · light' : state !== 'green' ? ' · load unchanged' : ''}`} />
              )}
              {backoff && (
                <PlanRow
                  title="Back-offs"
                  detail={`${backoff.weight} ${unit} × ${backoff.reps} · ${backoff.cap < backoff.programCap ? `up to ${backoff.cap} ${backoff.cap === 1 ? 'set' : 'sets'} today` : `until you miss a rep, up to ${backoff.cap} sets`}`}
                />
              )}
              {plan.accessories.map(a => (
                <PlanRow
                  key={a.name}
                  title={a.name}
                  detail={`${a.sets} × ${a.reps.replace('-', '–')}${a.priority ? ' · priority accessory' : ''}`}
                  chip={a.cut ? 'Cut today' : a.priority ? 'Priority' : undefined}
                  cut={a.cut}
                />
              ))}
            </ul>
            {plan.limits.limitedBy !== 'none' && !plan.topSetOnly && (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-3 text-xs text-amber-900 dark:text-amber-200">
                {yellowOrTime && state !== 'green'
                  ? `Time and readiness both limit today. ${plan.limits.limitedBy === 'readiness' ? 'Readiness' : 'Time'} is stricter, so back-offs are capped at ${plan.limits.backoffCap}. Loads stay the same.`
                  : plan.limits.limitedBy === 'time'
                    ? `Short on time, so back-offs are capped at ${plan.limits.backoffCap}. Cut accessories keep their weights for next time.`
                    : `Back-offs are capped at ${plan.limits.backoffCap} today. Loads stay the same.`}
              </p>
            )}
          </Card>

          <Button fullWidth size="lg" onClick={() => {
            saveLastTime(session.time, user?.id);
            dispatch({ type: 'start', now: Date.now() });
          }}>
            Start session
          </Button>
        </div>
        {readiness && (
          <ReadinessSheet
            open={sheet === 'readiness'}
            onClose={() => setSheet(null)}
            readiness={readiness}
            integrations={integrations}
            chosen={state}
            onChoose={chooseState}
            limits={sessionLimits(state, 60)}
          />
        )}
      </div>
    );
  }

  // ---------- Saving and the summary ----------
  const liftForSave = plan.lift;
  const accessoryNames = plan.accessories.map((a, i) => session.swaps[i] ?? a.name);

  const backoffNextFor = (): { title: string; detail: string } | null => {
    if (!plan.backoff) return null;
    const stored = (profile.program_state as { backoff?: Record<string, BackoffLiftState> } | undefined)?.backoff?.[liftForSave];
    const prior = stored && stored.cycleIndex === block.cycleIndex ? stored : EMPTY_BACKOFF_STATE;
    const change = nextBackoffState(prior, {
      phase: block.phase,
      mainSets: [
        ...(session.top ? [{ ...session.top, kind: 'top' as const }] : []),
        ...session.backoffs.map(b => ({ ...b, kind: 'backoff' as const })),
      ],
      backoffsCapped: plan.backoffsCapped && !session.backoffCapRaised,
    }).change;
    if (change > 0) return { title: 'Back-off load goes up 2.5%', detail: 'Two sessions in a row with every back-off at target.' };
    if (change < 0) return { title: 'Back-off load drops 5%', detail: 'The first back-off fell short two sessions in a row.' };
    return { title: 'Back-off load: no adjustment', detail: 'Two sessions in a row with every back-off at target moves it up 2.5%.' };
  };

  const handleFinish = async () => {
    if (!user || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const rows = buildSessionRows({
        userId: user.id, profile, lift: liftForSave, block, plan, session,
        // The state the session actually ran at; the suggestion stays on readiness_days.
        readiness: readiness ? { state, score: readiness.score } : null,
        accessoryNames,
      });
      const result = await saveTodaySession({
        existingSessionId: saved?.sessionId ?? null, rows, userId: user.id, profile,
        program: programCtx.program, lift: liftForSave, block, trainingMax: plan.trainingMax, tmChanges: tmChanges ?? [], unit,
        top: session.top,
      });
      setSaved(result);
      try { if (draftKey) localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
      dispatch({ type: 'goTo', stage: 'summary' });
    } catch (error) {
      console.error('Failed to save session:', error);
      const partial = error as { sessionId?: string; tmUpdate?: SaveResult['tmUpdate'] };
      if (partial.sessionId) setSaved({ sessionId: partial.sessionId, tmUpdate: partial.tmUpdate ?? null });
      setSaveError(partial.sessionId
        ? 'Session saved, but accessories didn\'t. Tap Finish session to try again.'
        : 'Session not saved. Your sets are still here. Tap Finish session when you\'re back online.');
    } finally {
      setSaving(false);
    }
  };

  if (session.stage === 'summary' && saved && !saveError) {
    const nextBlock = programCtx.schedule.weeks[programCtx.currentIndex + 1];
    // The new max starts with the next wave, so not with this wave's deload.
    const startsNext = !!saved.tmUpdate?.applied && nextBlock?.cycleIndex !== block.cycleIndex;
    const tm = startsNext ? saved.tmUpdate!.newTm : plan.trainingMax;
    const nextTop = nextBlock
      ? programCtx.program.prescribe({ block: nextBlock, lift: liftForSave, trainingMax: tm, unit, plates: availablePlates(profile) }).groups.find(g => g.kind === 'top')
      : undefined;
    const waveStart = saved.tmUpdate
      ? programCtx.program.prescribe({ block: { ...block, phase: 'accumulation' }, lift: liftForSave, trainingMax: saved.tmUpdate.newTm, unit, plates: availablePlates(profile) }).groups
      : null;
    const fmt = (g?: { weight: number; reps: number }) => (g ? `${g.weight} ${unit} × ${g.reps}` : '');
    return (
      <SessionDone
        userId={user!.id}
        sessionId={saved.sessionId}
        lift={liftForSave}
        liftName={name}
        eyebrow={eyebrow}
        programName={programCtx.program.name}
        unit={unit}
        session={session}
        planned={{ top: top ? { weight: top.weight, reps: top.reps } : null, backoffTarget: plan.backoff?.reps ?? 0, backoffWeight: plan.backoff?.weight ?? null }}
        accessories={plan.accessories.map((a, i) => ({ ...a, shownName: accessoryNames[i] }))}
        readiness={state}
        backoffNext={backoffNextFor()}
        topNext={nextTop && nextTop.pct != null ? {
          title: `Top set: ${Math.round(nextTop.pct * 1000) / 10}% of ${tm} ${unit}`,
          detail: startsNext ? 'Your new training max is in.' : saved.tmUpdate?.applied ? 'Your new training max starts next wave.'
            : saved.tmAlreadyCounted ? 'This wave’s AMRAP already set your training max.' : 'Training max only changes after the week 3 AMRAP.',
        } : null}
        tmUpdate={saved.tmUpdate}
        nextWave={waveStart ? { top: fmt(waveStart.find(g => g.kind === 'top')), backoff: fmt(waveStart.find(g => g.kind === 'backoff')) } : null}
        onRetryTm={async () => {
          if (!saved.tmUpdate || !session.top) return;
          await recordTrainingMaxChange({ lift: liftForSave, update: saved.tmUpdate, topSet: session.top, cycleIndex: block.cycleIndex });
          setSaved({ ...saved, tmUpdate: { ...saved.tmUpdate, applied: true } });
        }}
        onOpenHistory={onOpenProgress}
        onDone={async () => { await refreshProfile(); onDone(); }}
      />
    );
  }

  // ---------- Accessories ----------
  if (session.stage === 'accessories' || session.stage === 'summary') {
    const anyCut = plan.accessories.some(a => a.cut);
    const cutReason = !anyCut ? null : state !== 'green' && session.time < 60 ? 'both' : state !== 'green' ? 'readiness' : 'time';
    return (
      <>
      <AccessoriesStep
        userId={user!.id}
        eyebrow={session.time < 60 ? `${eyebrow} · ${session.time} min` : eyebrow}
        unit={unit}
        planned={plan.accessories}
        catalog={CATALOG}
        session={session}
        dispatch={dispatch}
        cutReason={cutReason}
        onFinish={handleFinish}
        onCancel={() => setConfirmCancel(true)}
        saving={saving}
        error={saveError}
      />
      <CancelSessionDialog open={confirmCancel} onKeep={() => setConfirmCancel(false)} onCancel={cancelSession} />
      </>
    );
  }

  // ---------- Top set and back-offs ----------
  const target = backoff?.reps ?? 0;
  // "One more set" past a lowered cap runs back-offs to the program's own cap.
  const cap = backoff ? (session.backoffCapRaised ? backoff.programCap : backoff.cap) : 0;
  const restRunning = session.restEndsAt != null;
  const showBackoffs = !!backoff && session.top != null;
  const topDone = session.top != null;
  const warmups = top && display !== 'off'
    ? calculateWarmupSets(top.weight, unit, liftLift, warmupOptions(profile, unit, liftLift)).fixedSets.map(w => ({ weight: w.weight, reps: w.reps, plates: platesFor(w.weight), percentage: w.percentage }))
    : [];
  const walkoutRange = top && display !== 'off'
    ? walkoutFor(profile, top.weight, unit, liftLift, block.phase === 'deload')
    : null;
  const walkout = walkoutRange && { ...walkoutRange, plates: platesFor(walkoutRange.low) };
  const warmupsFinished = session.warmupsSkipped || session.warmupsDone >= warmups.length;
  // The top set is next unless warm-ups are open and under way.
  const warmingUp = warmups.length > 0 && warmupOpen && !warmupsFinished && !topDone;

  // What happens to the back-off load next time, from this session.
  const backoffState: BackoffLiftState = (() => {
    const stored = (profile.program_state as { backoff?: Record<string, BackoffLiftState> } | undefined)?.backoff?.[liftLift];
    return stored && stored.cycleIndex === block.cycleIndex ? stored : EMPTY_BACKOFF_STATE;
  })();
  const nextChange = session.backoffsEnded
    ? nextBackoffState(backoffState, {
        phase: block.phase,
        mainSets: [
          ...(session.top ? [{ ...session.top, kind: 'top' as const }] : []),
          ...session.backoffs.map(b => ({ ...b, kind: 'backoff' as const })),
        ],
        backoffsCapped: plan.backoffsCapped && !session.backoffCapRaised,
      }).change
    : 0;
  const fullSets = session.backoffs.filter(b => b.reps >= target).length;
  const missIndex = session.backoffs.findIndex(b => b.reps < target);

  const editTitle = editing?.kind === 'top' ? `${name} · top set` : editing ? `${name} · back-off set ${editing.index + 1}` : '';
  const editSet = editing?.kind === 'top'
    ? session.top ?? (top ? { weight: top.weight, reps: top.minReps ?? top.reps } : { weight: 0, reps: 0 })
    : editing ? session.backoffs[editing.index] ?? { weight: backoff?.weight ?? 0, reps: target } : { weight: 0, reps: 0 };

  return (
    <div className="min-h-screen pb-24">
      {header}
      <div className="max-w-md mx-auto px-4 py-6 space-y-4">
        {warmups.length > 0 && !topDone && !session.warmupsSkipped && (
          <WarmupCard
            sets={warmups}
            walkout={walkout}
            unit={unit}
            topSetWeight={top!.weight}
            done={session.warmupsDone}
            open={warmupOpen}
            onToggle={() => setWarmupOpen(o => !o)}
            onLog={() => dispatch({ type: 'logWarmup', total: warmups.length, now: Date.now(), restSeconds: REST_TIMER_DEFAULTS.warmup })}
            onSkip={() => { dispatch({ type: 'skipWarmups' }); setWarmupOpen(false); }}
            restLeft={session.restEndsAt != null && !topDone ? Math.max(0, Math.ceil((session.restEndsAt - now) / 1000)) : null}
          />
        )}

        {top && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm text-gray-600 dark:text-gray-300">Top set{pctLabel}</h2>
              {topDone && <span className="rounded-full bg-green-50 dark:bg-green-900/30 px-2 py-0.5 text-xs font-semibold text-green-800 dark:text-green-300">Done</span>}
            </div>
            {!topDone && (
              <>
                <p className="text-5xl font-black text-gray-900 dark:text-gray-100 tabular-nums">
                  {top.weight} <span className="text-2xl font-semibold text-gray-400">{unit} × {top.reps}{top.isAmrap ? '+' : ''}</span>
                </p>
                <button type="button" onClick={() => setSheet('why')} className="inline-flex items-center gap-1 min-h-[44px] text-sm font-semibold text-blue-600 dark:text-blue-400 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  <Info className="h-4 w-4" aria-hidden="true" /> Why this weight?
                </button>
              </>
            )}
            <SetRow
              number={1}
              name="Top set"
              weight={session.top?.weight ?? top.weight}
              reps={session.top?.reps ?? top.reps}
              unit={unit}
              plates={platesFor(session.top?.weight ?? top.weight)}
              state={topDone ? 'done' : warmingUp ? 'upcoming' : 'current'}
              logLabel={top.isAmrap ? 'Enter reps' : 'Log'}
              onLog={() => (top.isAmrap
                ? setEditing({ kind: 'top' })
                : dispatch({ type: 'logTop', set: { weight: top.weight, reps: top.reps }, now: Date.now(), restSeconds: backoff ? restSeconds : 0 }))}
              onEdit={topDone ? undefined : () => setEditing({ kind: 'top' })}
            />
            {!topDone && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {top.isAmrap
                  ? `As many reps as you can, leaving 1 in the tank. At least ${top.minReps}.`
                  : 'Hit the target? Tap Log. Different reps or weight? Tap the numbers first.'}
              </p>
            )}
          </Card>
        )}

        {restRunning && topDone && !session.backoffsEnded && (
          <RestCard
            endsAt={session.restEndsAt!}
            totalSeconds={session.restTotal}
            onExtend={() => dispatch({ type: 'extendRest', seconds: 30 })}
            onSkip={() => dispatch({ type: 'skipRest' })}
          />
        )}

        {backoff && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm text-gray-600 dark:text-gray-300">Back-offs · {backoff.weight} {unit} × {backoff.reps}</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${session.backoffsEnded ? 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}`}>
                {session.backoffsEnded ? 'Done' : `Up to ${cap} today`}
              </span>
            </div>
            {!showBackoffs && (
              <p className="text-sm text-gray-600 dark:text-gray-300">Keep going until you miss a rep. The first miss ends your back-offs.</p>
            )}
            <ol className="space-y-2">
              {session.backoffs.map((b, i) => (
                <li key={i}>
                  <SetRow
                    number={i + 1} name={`Back-off set ${i + 1}`} weight={b.weight} reps={b.reps} unit={unit}
                    plates={platesFor(b.weight)} state={b.reps < target ? 'missed' : 'done'} targetReps={target}
                    onEdit={() => setEditing({ kind: 'backoff', index: i, current: false })}
                  />
                </li>
              ))}
              {!session.backoffsEnded && (
                <li>
                  <SetRow
                    number={session.backoffs.length + 1} name={`Back-off set ${session.backoffs.length + 1}`}
                    weight={backoff.weight} reps={backoff.reps} unit={unit} plates={platesFor(backoff.weight)}
                    state={topDone ? 'current' : 'upcoming'}
                    logLabel={topDone ? `Hit ${backoff.reps}` : 'Log'}
                    onLog={topDone ? () => dispatch({
                      type: 'logBackoff', set: { weight: backoff.weight, reps: backoff.reps }, target, cap, now: Date.now(), restSeconds,
                    }) : undefined}
                    onEdit={topDone ? () => setEditing({ kind: 'backoff', index: session.backoffs.length, current: true }) : undefined}
                  />
                </li>
              )}
            </ol>
            {topDone && !session.backoffsEnded && (
              <p className="text-xs text-center text-gray-500 dark:text-gray-400">Missed a rep? Tap the set to enter what you got.</p>
            )}
          </Card>
        )}

        {session.backoffsEnded && (
          <div className="rounded-2xl bg-blue-50 dark:bg-blue-900/30 p-4 text-sm text-blue-900 dark:text-blue-100" role="status">
            <p className="font-semibold">Back-offs done: {fullSets} {fullSets === 1 ? 'set' : 'sets'}</p>
            <p className="mt-1">
              {missIndex >= 0 ? `Drop-off at set ${missIndex + 1}. ` : `All ${fullSets} at target. `}
              Next {name.toLowerCase()} session: back-off load {nextChange > 0 ? 'goes up 2.5%' : nextChange < 0 ? 'drops 5%' : 'stays the same'}.
            </p>
            {backoff && missIndex === -1 && !session.backoffCapRaised && backoff.cap < backoff.programCap && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'raiseBackoffCap' })}
                className="mt-2 min-h-[44px] text-sm font-semibold text-blue-700 dark:text-blue-300 underline-offset-2 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                One more set
              </button>
            )}
            {backoff && !session.backoffCapRaised && backoff.cap < backoff.programCap && missIndex === -1 && (
              <p className="text-xs text-blue-800 dark:text-blue-200">
                Today's cap was {backoff.cap}. Feeling good? Keep going until you miss a rep, up to {backoff.programCap}.
              </p>
            )}
          </div>
        )}

        {(session.backoffsEnded || (topDone && !backoff)) && (
          <Button fullWidth size="lg" onClick={() => dispatch({ type: 'goTo', stage: 'accessories' })}>
            {plan.accessories.find(a => !a.cut) ? `Next: ${plan.accessories.find(a => !a.cut)!.name}` : 'Finish session'}
          </Button>
        )}

        <Button fullWidth variant="secondary" onClick={() => setConfirmCancel(true)}>Cancel session</Button>

      </div>

      {top && (
        <WhyWeightSheet
          open={sheet === 'why'}
          onClose={() => setSheet(null)}
          weight={top.weight}
          unit={unit}
          liftName={name}
          explanation={explainWeight({ liftName: name, trainingMax: top.trainingMax, pct: top.pct, weight: top.weight, lift: liftLift, unit, weekLabel, readiness: state, topSetOnly: plan.topSetOnly, plates })}
          onOpenHistory={() => { setSheet(null); onOpenProgress(); }}
        />
      )}
      <CancelSessionDialog open={confirmCancel} onKeep={() => setConfirmCancel(false)} onCancel={cancelSession} />
      <EditSetSheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editTitle}
        weight={editSet.weight}
        reps={editSet.reps}
        unit={unit}
        weightStep={loadIncrement(liftLift, unit, plates)}
        repHint={editing?.kind === 'top' ? (top?.isAmrap ? `at least ${top.minReps}` : `target ${top?.reps}`) : `target ${target}`}
        note={editing?.kind === 'backoff' ? 'Below the target ends your back-offs for today.' : undefined}
        onSave={set => {
          if (!editing) return;
          if (editing.kind === 'top') dispatch({ type: 'logTop', set, now: Date.now(), restSeconds: backoff ? restSeconds : 0 });
          else if (editing.current) dispatch({ type: 'logBackoff', set, target, cap, now: Date.now(), restSeconds });
          else dispatch({ type: 'editBackoff', index: editing.index, set, target, cap });
        }}
      />
    </div>
  );
}

function PlanRow({ title, detail, chip, cut }: { title: string; detail: string; chip?: string; cut?: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-xl p-3 ${cut ? 'border border-dashed border-gray-200 dark:border-gray-600 text-gray-400' : 'bg-gray-50 dark:bg-gray-900/40'}`}>
      <span className="flex-1 min-w-0">
        <span className={`block text-sm font-semibold ${cut ? 'text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>{title}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400">{detail}</span>
      </span>
      {chip && (
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${cut ? 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' : 'bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200'}`}>
          {chip}
        </span>
      )}
    </li>
  );
}


/** "Cancel this session?" The logged sets are thrown away; nothing was saved yet. */
function CancelSessionDialog({ open, onKeep, onCancel }: { open: boolean; onKeep: () => void; onCancel: () => void }) {
  return (
    <AccessibleModal isOpen={open} onClose={onKeep} title="Cancel this session?" sheet>
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          The sets you've logged today won't be saved, and nothing in your history changes. You can start this day again later.
        </p>
        <Button fullWidth variant="danger" onClick={onCancel}>Cancel session</Button>
        <Button fullWidth variant="tertiary" onClick={onKeep}>Keep training</Button>
      </div>
    </AccessibleModal>
  );
}

import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { calculateWarmupSets, convertWeightUnit } from '../../lib/calculations';
import { availablePlates } from '../../lib/plates';
import { trainingMaxFor } from '../../lib/programs/maxes';
import { trainingMaxesForWave } from '../../lib/programs/tmTiming';
import { useTrainingMaxChanges } from '../../hooks/useTrainingMaxChanges';
import { useProgramContext } from '../../hooks/useProgramContext';
import TmHistoryError from '../../components/features/TmHistoryError';
import { liftNames } from '../../lib/exercises';
import { meetAttempts, percentageChart } from '../../lib/tools';
import { platesPerSide } from '../../lib/today/plan';
import { barWeightFor, warmupOptions } from '../../lib/warmupSettings';
import type { LiftId } from '../../lib/programs/types';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import RadioCards from '../../components/ui/RadioCards';

const LIFTS: LiftId[] = ['squat', 'bench', 'deadlift', 'ohp'];

function LiftPicker({ value, onChange, lifts }: { value: LiftId; onChange: (l: LiftId) => void; lifts: LiftId[] }) {
  return (
    <RadioCards<LiftId>
      layout="segmented"
      ariaLabel="Lift"
      value={value}
      onSelect={onChange}
      options={lifts.map(l => ({ value: l, title: l === 'ohp' ? 'OHP' : (liftNames[l] ?? l).replace(' Press', '') }))}
    />
  );
}

/** Warm-up sets up to any working weight, from the same per-lift ramps Today uses. */
export function WarmupCalculator() {
  const { profile } = useAuth();
  const unit = profile?.unit_preference || 'lb';
  const [lift, setLift] = useState<LiftId>('squat');
  const [weight, setWeight] = useState('');
  const top = parseFloat(weight);
  const sets = top > 0 ? calculateWarmupSets(top, unit, lift, warmupOptions(profile, unit, lift)).fixedSets : [];
  const bar = barWeightFor(profile, unit);
  const plates = availablePlates(profile);

  return (
    <Card className="p-5 space-y-4">
      <LiftPicker value={lift} onChange={setLift} lifts={LIFTS} />
      <Input label={`Working weight (${unit})`} type="number" inputMode="decimal" value={weight} onChange={e => setWeight(e.target.value)} placeholder="e.g. 225" />
      {sets.length > 0 && (
        <ol className="space-y-2">
          {sets.map((s, i) => (
            <li key={i} className="flex items-center justify-between rounded-xl bg-gray-50 dark:bg-gray-900/40 p-3">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{s.weight} {unit} × {s.reps}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400">{platesPerSide(s.weight, bar, plates) ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-gray-500 dark:text-gray-400">Warm-ups round to the full plate step and never change your working weight.</p>
    </Card>
  );
}

/** Your training max at every 5%, rounded to your plates. */
export function PercentageChart() {
  const { profile } = useAuth();
  const unit = profile?.unit_preference || 'lb';
  const lifts = LIFTS.filter(l => profile && trainingMaxFor(profile, l) > 0);
  const [lift, setLift] = useState<LiftId>(lifts[0] ?? 'squat');
  const { changes, failed, retry } = useTrainingMaxChanges();
  const cycleIndex = useProgramContext()?.currentBlock?.cycleIndex;
  const tm = profile && changes ? trainingMaxesForWave(profile, changes, cycleIndex)[lift] : 0;
  const rows = tm > 0 ? percentageChart(tm, lift, unit, availablePlates(profile)) : [];

  if (failed) return <TmHistoryError onRetry={retry} />;
  if (!changes) return <Card className="p-5"><p className="text-sm text-gray-600 dark:text-gray-300" role="status">Loading your training max…</p></Card>;

  return (
    <Card className="p-5 space-y-4">
      {lifts.length > 1 && <LiftPicker value={lift} onChange={setLift} lifts={lifts} />}
      {tm > 0 ? (
        <table className="w-full text-sm">
          <caption className="text-left text-xs text-gray-500 dark:text-gray-400 mb-2">{liftNames[lift]} training max {tm} {unit}</caption>
          <thead><tr className="text-left text-xs text-gray-500 dark:text-gray-400"><th scope="col" className="py-1">Percent</th><th scope="col" className="py-1 text-right">Weight</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.pct} className="border-t border-gray-100 dark:border-gray-700">
                <td className="py-2 text-gray-600 dark:text-gray-300">{r.pct}%</td>
                <td className="py-2 text-right font-semibold tabular-nums text-gray-900 dark:text-gray-100">{r.weight} {unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-300">Set a training max in More → Program to see your chart.</p>
      )}
    </Card>
  );
}

/**
 * Openers, seconds and thirds from your tested maxes, in lb or kg. The unit
 * toggle is for this page only and never changes the saved preference.
 */
export function AttemptPicker() {
  const { profile } = useAuth();
  const savedUnit = profile?.unit_preference || 'lb';
  const [pickedUnit, setPickedUnit] = useState<'lb' | 'kg' | null>(null);
  const unit = pickedUnit ?? savedUnit;
  const tested: Partial<Record<LiftId, number | null | undefined>> = {
    squat: profile?.squat_tested_max, bench: profile?.bench_tested_max, deadlift: profile?.deadlift_tested_max,
  };
  const [lift, setLift] = useState<LiftId>('squat');
  // Kept with the unit it was typed in, so switching back and forth can't drift.
  const [override, setOverride] = useState<{ text: string; unit: string }>({ text: '', unit: savedUnit });
  const shown = (value: number) => Math.round(value * 10) / 10;
  const typed = parseFloat(override.text);
  const overrideText = override.unit === unit || !typed ? override.text : String(shown(convertWeightUnit(typed, override.unit, unit)));
  const testedHere = tested[lift] ? convertWeightUnit(tested[lift] as number, savedUnit, unit) : 0;
  const max = typed ? convertWeightUnit(typed, override.unit, unit) : testedHere;
  // Each unit loads with its own plates.
  const plates = availablePlates({ ...profile, unit_preference: unit });
  const attempts = max > 0 ? meetAttempts(max, lift, unit, plates) : [];

  return (
    <Card className="p-5 space-y-4">
      <LiftPicker value={lift} onChange={l => { setLift(l); setOverride({ text: '', unit }); }} lifts={['squat', 'bench', 'deadlift']} />
      <RadioCards<'lb' | 'kg'>
        layout="segmented"
        ariaLabel="Units"
        value={unit === 'kg' ? 'kg' : 'lb'}
        onSelect={setPickedUnit}
        options={[{ value: 'lb', title: 'lb' }, { value: 'kg', title: 'kg' }]}
      />
      <Input
        label={`1RM to plan from (${unit})`}
        type="number"
        inputMode="decimal"
        value={overrideText}
        onChange={e => setOverride({ text: e.target.value, unit })}
        placeholder={testedHere ? `Your tested max: ${shown(testedHere)}` : unit === 'kg' ? 'e.g. 140' : 'e.g. 315'}
      />
      {attempts.length > 0 && (
        <ol className="space-y-2">
          {attempts.map(a => (
            <li key={a.label} className="rounded-xl bg-gray-50 dark:bg-gray-900/40 p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{a.label} · {a.pct}%</span>
                <span className="text-lg font-black tabular-nums text-gray-900 dark:text-gray-100">{a.weight} {unit}</span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">{a.note}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

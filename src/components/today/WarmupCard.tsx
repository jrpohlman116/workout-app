import { ChevronDown, ChevronUp } from 'lucide-react';
import Card from '../ui/Card';
import SetRow from './SetRow';
import { formatRest } from '../../hooks/useActiveSession';

export interface WarmupSet {
  weight: number;
  reps: number;
  plates: string | null;
  /** Percent of the top set; 0 for the empty bar. */
  percentage?: number;
}

interface WarmupCardProps {
  sets: WarmupSet[];
  unit: string;
  /** Today's top set weight, which every percentage is of. */
  topSetWeight: number;
  done: number;
  open: boolean;
  onToggle: () => void;
  onLog: () => void;
  onSkip: () => void;
  /** Seconds of warm-up rest left, when it's running. */
  restLeft: number | null;
  /** Optional heavy walk-out after the last warm-up, when it's turned on. */
  walkout?: { low: number; high: number; plates: string | null } | null;
}

/**
 * Optional warm-ups above the top set (proposal #1, decision 8). They never
 * change the top set, round to 5 lb on every lift, and are not saved with the
 * session's main sets.
 */
export default function WarmupCard({ sets, unit, topSetWeight, done, open, onToggle, onLog, onSkip, restLeft, walkout }: WarmupCardProps) {
  // A percentage of 0 is the empty bar; a lift with a starting weight has none.
  const fromBar = !sets[0]?.percentage;
  const loaded = fromBar ? sets.slice(1) : sets;
  const lightest = loaded[0]?.weight;
  const heaviest = loaded[loaded.length - 1]?.weight;
  const range = lightest === heaviest ? `${lightest} ${unit}` : `${lightest} to ${heaviest} ${unit}`;
  const summary = lightest == null ? 'Empty bar.' : fromBar ? `Empty bar, then ${range}.` : `${range}.`;

  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls="warmup-sets"
          className="flex flex-1 items-center justify-between gap-2 min-h-[44px] text-left rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <h2 className="text-h4 text-gray-900 dark:text-gray-100">Warm-ups</h2>
          <span className="flex items-center gap-1 text-xs text-gray-400">
            {open ? `${done} of ${sets.length}` : `${sets.length} sets · optional`}
            {open ? <ChevronUp className="h-5 w-5 text-gray-500" aria-hidden="true" /> : <ChevronDown className="h-5 w-5 text-gray-500" aria-hidden="true" />}
          </span>
        </button>
        {open && (
          <button type="button" onClick={onSkip} className="min-h-[44px] px-2 text-sm font-semibold text-blue-600 dark:text-blue-400 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            Skip
          </button>
        )}
      </div>
      {!open && <p className="text-sm text-gray-600 dark:text-gray-300">{summary} Tap to open.</p>}
      {open && (
        <div id="warmup-sets" className="space-y-2">
          {restLeft != null && restLeft > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-gray-50 dark:bg-gray-900/40 px-3 py-2 text-sm">
              <span className="text-gray-600 dark:text-gray-300">Rest <span className="font-bold tabular-nums text-gray-900 dark:text-gray-100">{formatRest(restLeft)}</span></span>
              <span className="text-xs text-gray-400">Warm-up rest is 1 min</span>
            </div>
          )}
          <ol className="space-y-2">
            {sets.map((s, i) => (
              <li key={i}>
                <SetRow
                  number={i + 1}
                  name={`Warm-up set ${i + 1}`}
                  weight={s.weight}
                  reps={s.reps}
                  unit={unit}
                  plates={s.percentage ? [`${s.percentage}% of top set`, s.plates].filter(Boolean).join(' · ') : 'Empty bar'}
                  state={i < done ? 'done' : i === done ? 'current' : 'upcoming'}
                  onLog={i === done ? onLog : undefined}
                />
              </li>
            ))}
          </ol>
          {walkout && (
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-1">
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Heavy walk-out (optional): {walkout.low} to {walkout.high} {unit}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {walkout.plates ? `${walkout.low} ${unit} is ${walkout.plates}. ` : ''}Set the safeties, unrack and hold for 5–10 seconds, with no rep. Rest 3–5 minutes before your top set. On bench, use a spotter.
              </p>
            </div>
          )}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Percentages are of today’s {topSetWeight} {unit} top set, not your training max. Warm-ups round to {unit === 'kg' ? '2.5' : '5'} to keep plate changes simple. Logging them is optional and never changes your top set.
          </p>
        </div>
      )}
    </Card>
  );
}

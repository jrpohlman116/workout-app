import { useId } from 'react';
import { BODY_VIEWS, VIEW_HEIGHT, VIEW_WIDTH } from '../../lib/muscleMapShapes';
import { muscleList, type Muscle } from '../../lib/muscles';

interface MuscleMapProps {
  primary: Muscle[];
  secondary: Muscle[];
}

const GAP = 20;
const CAPTION = 24;

const FILLS = {
  primary: 'fill-blue-600 dark:fill-blue-400',
  secondary: 'fill-blue-300 dark:fill-blue-800',
  none: 'fill-gray-300 dark:fill-gray-700',
} as const;

const SWATCHES = {
  primary: 'bg-blue-600 dark:bg-blue-400',
  secondary: 'bg-blue-300 dark:bg-blue-800',
  none: 'bg-gray-300 dark:bg-gray-700',
} as const;

/**
 * Front and back figures with the session's muscles filled in. The picture
 * is one image with a text alternative; the legend under it lists the same
 * muscles in words, so nothing rests on color alone.
 */
export default function MuscleMap({ primary, secondary }: MuscleMapProps) {
  const titleId = useId();
  const primarySet = new Set(primary);
  const secondarySet = new Set(secondary);
  const tone = (m: Muscle) => (primarySet.has(m) ? 'primary' : secondarySet.has(m) ? 'secondary' : 'none');
  const title = [
    primary.length ? `Primary: ${muscleList(primary).toLowerCase()}.` : '',
    secondary.length ? `Secondary: ${muscleList(secondary).toLowerCase()}.` : '',
  ].filter(Boolean).join(' ');

  return (
    <figure className="space-y-4">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH * 2 + GAP} ${VIEW_HEIGHT + CAPTION}`}
        role="img"
        aria-labelledby={titleId}
        className="mx-auto block w-full max-w-xs"
      >
        <title id={titleId}>{`Muscle map, front and back. ${title}`}</title>
        {BODY_VIEWS.map((view, i) => (
          <g key={view.id} transform={`translate(${i * (VIEW_WIDTH + GAP)} 0)`} data-view={view.id}>
            <path d={view.outline} className="fill-gray-100 dark:fill-gray-900 stroke-gray-300 dark:stroke-gray-600" strokeWidth={1.5} />
            {view.muscles.map((shape, j) => (
              <path
                key={j}
                d={shape.d}
                data-muscle={shape.muscle}
                data-tone={tone(shape.muscle)}
                className={`${FILLS[tone(shape.muscle)]} stroke-gray-100 dark:stroke-gray-900`}
                strokeWidth={1}
              />
            ))}
            <text
              x={VIEW_WIDTH / 2}
              y={VIEW_HEIGHT + CAPTION - 4}
              textAnchor="middle"
              fontSize={13}
              className="fill-gray-500 dark:fill-gray-400"
            >
              {view.label}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <dl className="space-y-2 text-sm">
          {primary.length > 0 && <LegendRow tone="primary" label="Primary" muscles={primary} />}
          {secondary.length > 0 && <LegendRow tone="secondary" label="Secondary" muscles={secondary} />}
          <LegendRow tone="none" label="Not worked" text="Everything else" />
        </dl>
      </figcaption>
    </figure>
  );
}

function LegendRow({ tone, label, muscles, text }: { tone: keyof typeof SWATCHES; label: string; muscles?: Muscle[]; text?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${SWATCHES[tone]}`} aria-hidden="true" />
      <dt className="w-24 shrink-0 font-semibold text-gray-900 dark:text-gray-100">{label}</dt>
      <dd className="text-gray-600 dark:text-gray-300">{muscles ? muscleList(muscles) : text}</dd>
    </div>
  );
}

import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import MuscleMap from '../../components/features/MuscleMap';
import SessionDone from '../../pages/Today/SessionDone';
import { initialSession } from '../../lib/today/session';

vi.mock('../../lib/supabase', () => {
  const query = {
    select: () => query, eq: () => query, neq: () => query, order: () => query, limit: () => query,
    maybeSingle: () => Promise.resolve({ data: null }),
  };
  return { supabase: { from: () => query } };
});

describe('MuscleMap', () => {
  it('is one image with a name that lists the muscles in words', () => {
    render(<MuscleMap primary={['quads', 'glutes']} secondary={['lowerBack']} />);
    expect(screen.getByRole('img', { name: 'Muscle map, front and back. Primary: quads and glutes. Secondary: lower back.' })).toBeInTheDocument();
  });

  it('fills primary and secondary regions and leaves the rest untouched', () => {
    const { container } = render(<MuscleMap primary={['chest']} secondary={['triceps']} />);
    const tones = (m: string) => [...container.querySelectorAll(`[data-muscle="${m}"]`)].map(p => p.getAttribute('data-tone'));
    expect(tones('chest')).toEqual(['primary', 'primary']);
    expect(tones('triceps')).toEqual(['secondary', 'secondary']);
    expect(new Set(tones('quads'))).toEqual(new Set(['none']));
  });

  it('has a text legend, so color isn’t the only cue', () => {
    render(<MuscleMap primary={['chest', 'triceps']} secondary={['shoulders']} />);
    const term = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(term('Primary')).toBe('Chest and triceps');
    expect(term('Secondary')).toBe('Shoulders');
    expect(term('Not worked')).toBe('Everything else');
  });

  it('skips an empty secondary row', () => {
    render(<MuscleMap primary={['calves']} secondary={[]} />);
    expect(screen.queryByText('Secondary', { selector: 'dt' })).not.toBeInTheDocument();
  });
});

describe('SessionDone muscle map', () => {
  const props = (overrides: Partial<Parameters<typeof SessionDone>[0]> = {}) => ({
    userId: 'u1', sessionId: 's1', lift: 'bench' as const, liftName: 'Bench Press', eyebrow: 'Week 1',
    programName: 'Juggernaut', unit: 'lb' as const,
    session: {
      ...initialSession(60), stage: 'summary' as const,
      top: { weight: 185, reps: 5 }, backoffs: [{ weight: 165, reps: 5 }],
      accessories: { 0: [{ weight: 50, reps: 12 }], 2: [{ weight: 0, reps: 10 }] },
    },
    planned: { top: { weight: 185, reps: 5 }, backoffTarget: 5, backoffWeight: 165 },
    accessories: [
      { name: 'Cable Rows', sets: 3, reps: '10-15', priority: false, cut: false, shownName: 'Cable Rows' },
      { name: 'Rear Delt Flyes', sets: 3, reps: '12-15', priority: false, cut: false, shownName: 'Rear Delt Flyes' },
      { name: 'Tricep Pressdowns', sets: 3, reps: '8-12', priority: false, cut: false, shownName: 'My Cable Thing' },
    ],
    readiness: 'green' as const, backoffNext: null, topNext: null, tmUpdate: null, nextWave: null,
    onRetryTm: vi.fn(), onOpenHistory: vi.fn(), onDone: vi.fn(),
    ...overrides,
  });

  it('shows the main lift and the accessories that were done', () => {
    render(<SessionDone {...props()} />);
    const card = screen.getByRole('heading', { name: 'Muscles worked' }).parentElement!;
    const term = (label: string) => within(card).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    // Bench plus cable rows; rear delt flyes were skipped.
    expect(term('Primary')).toBe('Chest, upper back, lats and triceps');
    expect(term('Secondary')).toBe('Shoulders, rear delts and biceps');
    expect(within(card).getByText('Not on the map: My Cable Thing')).toBeInTheDocument();
  });

  it('hides the card when nothing mapped was done', () => {
    render(<SessionDone {...props({ session: { ...initialSession(60), stage: 'summary' }, accessories: [] })} />);
    expect(screen.queryByRole('heading', { name: 'Muscles worked' })).not.toBeInTheDocument();
  });
});

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import WarmupCard from '../../components/today/WarmupCard';
import { calculateWarmupSets } from '../../lib/calculations';

describe('warm-up percentages', () => {
  it('shows each set’s percentage and names the top set as the base', () => {
    const sets = calculateWarmupSets(215, 'lb', 'squat').fixedSets.map(s => ({ ...s, plates: null }));
    render(<WarmupCard sets={sets} unit="lb" topSetWeight={215} done={0} open onToggle={() => {}} onLog={() => {}} onSkip={() => {}} restLeft={null} />);
    expect(screen.getByText('Empty bar')).toBeInTheDocument();
    for (const pct of [40, 50, 60, 70, 80]) expect(screen.getByText(`${pct}% of top set`)).toBeInTheDocument();
    expect(screen.getByText(/today’s 215 lb top set, not your training max/)).toBeInTheDocument();
  });
});

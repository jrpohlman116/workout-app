import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import WarmupCard from '../../components/today/WarmupCard';
import { calculateWarmupSets } from '../../lib/calculations';

describe('warm-up percentages', () => {
  it('shows each set’s percentage and names the top set as the base', () => {
    const sets = calculateWarmupSets(215, 'lb', 'squat').fixedSets.map(s => ({ ...s, plates: null }));
    render(<WarmupCard sets={sets} unit="lb" topSetWeight={215} done={0} open onToggle={() => {}} onLog={() => {}} onSkip={() => {}} restLeft={null} />);
    expect(screen.getByText('Empty bar')).toBeInTheDocument();
    for (const pct of [40, 55, 70, 85, 92]) expect(screen.getByText(`${pct}% of top set`)).toBeInTheDocument();
    expect(screen.getByText(/today’s 215 lb top set, not your training max/)).toBeInTheDocument();
  });

  const card = (props: Partial<Parameters<typeof WarmupCard>[0]>) => render(
    <WarmupCard sets={[]} unit="lb" topSetWeight={300} done={0} open={false} onToggle={() => {}} onLog={() => {}} onSkip={() => {}} restLeft={null} {...props} />,
  );

  it('summarizes a lift that starts at a set weight without mentioning the bar', () => {
    const sets = calculateWarmupSets(300, 'lb', 'deadlift').fixedSets.map(s => ({ ...s, plates: null }));
    card({ sets });
    expect(screen.getByText('135 to 275 lb. Tap to open.')).toBeInTheDocument();
  });

  it('offers the heavy walk-out only when one is passed', () => {
    const sets = calculateWarmupSets(225, 'lb', 'squat').fixedSets.map(s => ({ ...s, plates: null }));
    card({ sets, open: true });
    expect(screen.queryByText(/walk-out/i)).not.toBeInTheDocument();
    card({ sets, open: true, walkout: { low: 235, high: 250, plates: '45 + 45 + 5 per side' } });
    expect(screen.getByText('Heavy walk-out (optional): 235 to 250 lb')).toBeInTheDocument();
    expect(screen.getByText(/Set the safeties.*No rep|Set the safeties.*with no rep/)).toBeInTheDocument();
  });
});

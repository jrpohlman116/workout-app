import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ profile: null, user: null }) }));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn() } }));

const { default: MorePage } = await import('../../pages/More');

const show = (page?: string) => {
  const onOpen = vi.fn();
  const onBack = vi.fn();
  render(<MorePage page={page} onOpen={onOpen} onBack={onBack} />);
  return { onOpen, onBack };
};

describe('1RM, Wilks and plate tools', () => {
  it('lists each one on More', async () => {
    const { onOpen } = show();
    for (const name of [/Plate calculator/, /1RM estimator/, /Wilks score/]) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Wilks score/ }));
    expect(onOpen).toHaveBeenCalledWith('wilks');
  });

  it.each([
    ['1rm', '1RM estimator', 'Repetitions'],
    ['wilks', 'Wilks score', 'Bodyweight'],
    ['plates', 'Plate calculator', 'Target Weight (lb)'],
  ])('gives %s its own page with no tabs', async (page, title, field) => {
    const { onBack } = show(page);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByLabelText(field)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('still calculates an estimated max', async () => {
    show('1rm');
    await userEvent.type(screen.getByLabelText('Weight'), '200');
    await userEvent.type(screen.getByLabelText('Repetitions'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect(screen.getByText('Estimated 1RM')).toBeInTheDocument();
  });
});

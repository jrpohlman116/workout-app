import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const profile = { unit_preference: 'lb', squat_tested_max: 315 };
const from = vi.fn();
const rpc = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ profile, user: { id: 'u' } }) }));
vi.mock('../../lib/supabase', () => ({ supabase: { from, rpc } }));

const { AttemptPicker } = await import('../../pages/More/Tools');

const weights = () => screen.getAllByRole('listitem').map(li => li.textContent?.match(/([\d.]+ (lb|kg))/)?.[1]);

describe('meet attempt units', () => {
  it('shows kg attempts and back to lb without saving a preference', async () => {
    render(<AttemptPicker />);
    expect(screen.getByRole('radio', { name: 'lb' })).toBeChecked();
    const inPounds = weights();

    await userEvent.click(screen.getByRole('radio', { name: 'kg' }));
    // 315 lb is 142.9 kg.
    expect(screen.getByPlaceholderText('Your tested max: 142.9')).toBeInTheDocument();
    expect(weights()).toEqual(['127.5 kg', '135 kg', '142.5 kg']);

    await userEvent.click(screen.getByRole('radio', { name: 'lb' }));
    expect(weights()).toEqual(inPounds);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(profile.unit_preference).toBe('lb');
  });

  it('converts a typed max and returns to exactly what was typed', async () => {
    render(<AttemptPicker />);
    const input = () => screen.getByLabelText(/1RM to plan from/);
    await userEvent.type(input(), '400');
    await userEvent.click(screen.getByRole('radio', { name: 'kg' }));
    expect(input()).toHaveValue(181.4);
    await userEvent.click(screen.getByRole('radio', { name: 'lb' }));
    expect(input()).toHaveValue(400);
  });
});

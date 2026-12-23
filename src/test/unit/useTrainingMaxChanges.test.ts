import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const order = vi.fn();
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order }) }) }) } }));
const auth = { user: { id: 'u' }, profile: { squat_max: 250 } };
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));

const { useTrainingMaxChanges } = await import('../../hooks/useTrainingMaxChanges');

describe('loading training max history', () => {
  it('reports a returned error as a failure, not an empty history, and can retry', async () => {
    order.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    order.mockResolvedValueOnce({ data: [], error: null });
    const { result } = renderHook(() => useTrainingMaxChanges());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.changes).toBeNull();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.changes).toEqual([]));
    expect(result.current.failed).toBe(false);
  });
});

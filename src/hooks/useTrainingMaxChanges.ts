import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase, type TrainingMaxChange } from '../lib/supabase';

export interface TrainingMaxHistory {
  /** Oldest first. Null while loading and after a failed load. */
  changes: TrainingMaxChange[] | null;
  failed: boolean;
  retry: () => void;
}

/**
 * The signed-in user's training max history. Without it there's no telling
 * which max a wave runs on, so callers show no loads (and change no max) until
 * `changes` is set.
 */
export function useTrainingMaxChanges(): TrainingMaxHistory {
  const { user, profile } = useAuth();
  const [state, setState] = useState<Pick<TrainingMaxHistory, 'changes' | 'failed'>>({ changes: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('training_max_changes')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true });
        // Supabase reports a failed query here rather than throwing.
        if (error) throw error;
        if (!cancelled) setState({ changes: (data ?? []) as TrainingMaxChange[], failed: false });
      } catch (error) {
        console.warn('Failed to load training max history:', error);
        if (!cancelled) setState({ changes: null, failed: true });
      }
    })();
    return () => { cancelled = true; };
  }, [userId, attempt, profile?.squat_max, profile?.bench_max, profile?.deadlift_max, profile?.ohp_max]);

  const retry = useCallback(() => {
    setState({ changes: null, failed: false });
    setAttempt(a => a + 1);
  }, []);

  return { ...state, retry };
}

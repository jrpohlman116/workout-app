import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase, type TrainingMaxChange } from '../lib/supabase';

/**
 * The signed-in user's training max history, oldest first. Null while loading,
 * so callers don't show a wave's loads from the wrong training max. A failed
 * load gives an empty history, which means the profile's current maxes.
 */
export function useTrainingMaxChanges(): TrainingMaxChange[] | null {
  const { user, profile } = useAuth();
  const [changes, setChanges] = useState<TrainingMaxChange[] | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      let rows: TrainingMaxChange[] = [];
      try {
        const { data } = await supabase
          .from('training_max_changes')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true });
        rows = (data ?? []) as TrainingMaxChange[];
      } catch (error) {
        console.warn('Failed to load training max history:', error);
      }
      if (!cancelled) setChanges(rows);
    })();
    return () => { cancelled = true; };
  }, [userId, profile?.squat_max, profile?.bench_max, profile?.deadlift_max, profile?.ohp_max]);

  return changes;
}

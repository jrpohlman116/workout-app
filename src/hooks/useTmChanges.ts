import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { loadTmChanges } from '../lib/programs/tmChanges';
import type { TrainingMaxChange } from '../lib/supabase';

/**
 * The user's training max history, reloaded when a max changes. Null until the
 * first load, so callers don't show loads from the wrong training max.
 */
export function useTmChanges(): TrainingMaxChange[] | null {
  const { user, profile } = useAuth();
  const [changes, setChanges] = useState<TrainingMaxChange[] | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    loadTmChanges(userId).then(rows => { if (!cancelled) setChanges(rows); });
    return () => { cancelled = true; };
  }, [userId, profile?.squat_max, profile?.bench_max, profile?.deadlift_max, profile?.ohp_max]);

  return changes;
}

import { describe, it, expect } from 'vitest';
import { supabase } from '../../lib/supabase';
import { recordManualTrainingMax } from '../../lib/programs/tmChanges';
import { cleanupTestUser, createTestProfile, createTestUser, generateTestEmail, signOutTestUser, waitForAuth } from './testHelpers';

describe('switching units', () => {
  it('converts training max history and the overhead press with the profile', async () => {
    const userId = (await createTestUser(generateTestEmail(), 'TestPassword123!')).user!.id;
    await waitForAuth();
    await createTestProfile(userId, { squat_max: 250, ohp_max: 135, ohp_tested_max: 150 });
    await recordManualTrainingMax({ userId, lift: 'squat', previousTm: 240, newTm: 250 });

    expect((await supabase.rpc('convert_user_units', { p_new_unit: 'kg' })).error).toBeNull();

    const profile = (await supabase.from('user_profiles').select('squat_max, ohp_max, ohp_tested_max').eq('id', userId).single()).data;
    const change = (await supabase.from('training_max_changes').select('old_tm, new_tm').eq('user_id', userId).single()).data;
    expect(profile).toEqual({ squat_max: 112.5, ohp_max: 60, ohp_tested_max: 67.5 });
    // The history's newest max still matches the profile, which the app relies on.
    expect(change).toEqual({ old_tm: 110, new_tm: 112.5 });

    await cleanupTestUser(userId);
    await signOutTestUser();
  });
});

import { test as base, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PASSWORD = 'TestPassword123!';

interface Lifter {
  id: string;
  email: string;
  /** Service-role client, to seed data and check what was saved. */
  db: SupabaseClient;
}

/** A new, onboarded 5/3/1 lifter for each test, removed afterwards. */
export const test = base.extend<{ lifter: Lifter }>({
  // Playwright reads fixture dependencies from this destructuring, empty or not.
  // eslint-disable-next-line no-empty-pattern
  lifter: async ({}, provide) => {
    const db = createClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false } });
    const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    if (error) throw error;
    const id = data.user.id;
    const profile = await db.from('user_profiles').upsert({
      id, bodyweight: 180, gender: 'male', unit_preference: 'lb', program_id: 'five_three_one',
      squat_max: 250, bench_max: 200, deadlift_max: 300, ohp_max: 120, squat_tested_max: 315,
      current_cycle: 1, current_week: 1, onboarding_completed: true,
    });
    if (profile.error) throw profile.error;
    await provide({ id, email, db });
    await db.auth.admin.deleteUser(id);
  },
});

export async function signIn(page: Page, lifter: Lifter) {
  await page.goto('/');
  await page.locator('input[type="email"]').fill(lifter.email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible({ timeout: 20_000 });
}

export { expect };

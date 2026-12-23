import { test, expect, signIn } from './lifter';

const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

test("shows last night's Oura sleep and HRV in the readiness sheet", async ({ page, lifter }) => {
  await lifter.db.from('user_integrations').insert({ user_id: lifter.id, provider: 'oura', status: 'connected', last_synced_at: new Date().toISOString() });
  await lifter.db.from('wearable_days').insert({
    user_id: lifter.id, date: today(), provider: 'oura',
    hrv_ms: 20, hrv_baseline_ms: 30, sleep_minutes: 311, sleep_baseline_minutes: 420,
  });
  await signIn(page, lifter);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Change today’s plan' }).click();

  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('20 ms');
  await expect(sheet).toContainText('5h 11m');
});

test('logs a squat session from Home through to the database', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Start session' }).click();

  // Week 1 of 5/3/1: 75% of the 250 training max, then back-offs.
  await page.getByRole('button', { name: /^Log: Top set, 190 lb/ }).click();
  await page.getByRole('button', { name: /^Hit 5: Back-off set 1,/ }).click();
  await page.getByRole('button', { name: /^Hit 5: Back-off set 2,/ }).click();
  // Entering fewer reps ends the back-offs.
  await page.getByRole('button', { name: /^Back-off set 3: .* Edit$/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Decrease reps' }).click();
  await sheet.getByRole('button', { name: 'Save set' }).click();
  await expect(page.getByText('Back-offs done: 2 sets')).toBeVisible();

  await page.getByRole('button', { name: /^(Next:|Finish session)/ }).click();
  await page.getByRole('button', { name: 'Finish session' }).click();

  await expect.poll(async () => {
    const { data } = await lifter.db.from('workout_sessions')
      .select('lift_type, weight_lifted, reps_performed, main_sets_data').eq('user_id', lifter.id);
    return data?.map(s => ({ lift: s.lift_type, weight: s.weight_lifted, reps: s.reps_performed, sets: s.main_sets_data?.length }));
  }).toEqual([{ lift: 'squat', weight: 190, reps: 5, sets: 4 }]);
});

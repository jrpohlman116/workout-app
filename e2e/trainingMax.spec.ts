import { test, expect, signIn } from './lifter';

// The reported bug: a 240 training max, week 3 AMRAP of 215 × 3+, three reps.
test('the week 3 AMRAP raises the max for the next wave only', async ({ page, lifter }) => {
  await lifter.db.from('user_profiles')
    .update({ squat_max: 240, current_week: 3, current_week_index: 2 }).eq('id', lifter.id);
  await signIn(page, lifter);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Start session' }).click();

  await page.getByRole('button', { name: /^Enter reps: Top set, 215 lb/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save set' }).click();
  await page.getByRole('button', { name: /^Back-off set 1: .* Edit$/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Decrease reps' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save set' }).click();
  await page.getByRole('button', { name: /^(Next:|Finish session)/ }).click();
  await page.getByRole('button', { name: 'Finish session' }).click();

  await expect.poll(async () => {
    const { data } = await lifter.db.from('user_profiles').select('squat_max').eq('id', lifter.id).single();
    return data?.squat_max;
  }).toBe(250);

  await page.goto('/progress');
  await expect(page.getByText('training max 240 lb')).toBeVisible();
  const wave = page.getByRole('heading', { name: 'This wave' }).locator('..').getByRole('listitem');
  await expect(wave).toContainText(['180 × 5', '205 × 3', '215 × 3+', '155']);
  // Week 3 is checked off, not still current.
  await expect(wave.nth(2).getByLabel('Done')).toBeVisible();
  await expect(page.getByText('Next wave preview · training max 250 lb')).toBeVisible();
  await expect(page.getByRole('table')).not.toContainText('260');
});

test('each warm-up set says what percentage of the top set it is', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByRole('button', { name: /^Warm-ups/ }).click();

  await expect(page.getByText(/% of top set/).first()).toBeVisible();
  await expect(page.getByText('Percentages are of today’s 190 lb top set, not your training max.', { exact: false })).toBeVisible();
});

test('a hand edit to a max is recorded in its history', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/program');
  const squat = page.getByLabel('Training max (lb)').first();
  await expect(squat).toHaveValue('250');
  await squat.fill('265');
  await page.getByRole('button', { name: 'Save', exact: true }).last().click(); // the maxes form's own Save

  await expect.poll(async () => {
    const { data } = await lifter.db.from('training_max_changes')
      .select('old_tm, new_tm, reason').eq('user_id', lifter.id).eq('lift', 'squat').eq('reason', 'manual');
    return data;
  }).toEqual([{ old_tm: 250, new_tm: 265, reason: 'manual' }]);
});

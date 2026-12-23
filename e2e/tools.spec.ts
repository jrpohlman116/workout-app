import { test, expect, signIn } from './lifter';

test('meet attempts switch to kg without changing the saved unit', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/attempts');
  await expect(page.getByText('Third · 100%')).toBeVisible();
  await expect(page.getByRole('listitem').last()).toContainText('315 lb');

  await page.getByRole('radio', { name: 'kg' }).click();
  await expect(page.getByRole('listitem').last()).toContainText('142.5 kg');

  await page.reload();
  await expect(page.getByRole('radio', { name: 'lb' })).toBeChecked();
  const { data } = await lifter.db.from('user_profiles').select('unit_preference').eq('id', lifter.id).single();
  expect(data?.unit_preference).toBe('lb');
});

test('the 1RM estimator calculates', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/1rm');
  await page.getByLabel('Weight', { exact: true }).fill('200');
  await page.getByLabel('Repetitions').fill('5');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText('233', { exact: true })).toBeVisible();
});

import { test, expect, signIn } from './lifter';

test('Wilks and Plates each open from More as their own page and calculate', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more');

  await page.getByRole('button', { name: /Wilks score/ }).click();
  await expect(page).toHaveURL(/\/more\/wilks$/);
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.getByLabel('Squat Max').fill('315');
  await page.getByLabel('Bench Press Max').fill('225');
  await page.getByLabel('Deadlift Max').fill('405');
  await page.getByLabel('Bodyweight').fill('180');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText('288.96')).toBeVisible();

  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await page.getByRole('button', { name: /Plate calculator/ }).click();
  await expect(page).toHaveURL(/\/more\/plates$/);
  await page.getByLabel('Target Weight (lb)').fill('285');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText('Plates (both sides)').locator('..')).toContainText('240 lb');
});

test('the plate calculator saves which plates you have', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/plates');
  await page.getByRole('button', { name: '25 lb', exact: true }).click();
  await page.getByLabel('Target Weight (lb)').fill('225');
  await page.getByRole('button', { name: 'Calculate' }).click();

  await expect.poll(async () => {
    const { data } = await lifter.db.from('user_profiles').select('available_plates_lb').eq('id', lifter.id).single();
    return data?.available_plates_lb;
  }).toEqual([45, 35, 10, 5, 2.5]); // a new profile has these plus 25
});

test('the old calculator link lands on the 1RM estimator', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/calculator');
  await expect(page.getByRole('heading', { level: 1, name: '1RM estimator' })).toBeVisible();
});

import { test, expect, signIn } from './lifter';
import type { Page } from '@playwright/test';

// Week 1 squat: 75% of the 250 training max is a 190 lb top set.
const openWarmups = async (page: Page) => {
  await page.goto('/today');
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByRole('button', { name: /^Warm-ups/ }).click();
};
const warmupRows = (page: Page) => page.locator('#warmup-sets li');

test('ramps by percentage of the top set, with no walk-out by default', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await openWarmups(page);

  await expect(warmupRows(page)).toContainText([
    '45 lb × 10', '75 lb × 5', '105 lb × 5', '135 lb × 3', '160 lb × 1', '175 lb × 1',
  ]);
  await expect(page.getByText(/walk-out/i)).toHaveCount(0);
});

test('a preset, a start weight and the walk-out carry through to Today', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/training');
  await page.getByRole('radio', { name: /^Quick/ }).click();
  await page.getByLabel('Squat (lb)').fill('95');
  await page.getByLabel('Squat (lb)').blur();
  await page.getByRole('switch', { name: /Heavy walk-out/ }).click();

  await expect.poll(async () => {
    const { data } = await lifter.db.from('user_profiles').select('warmup_settings').eq('id', lifter.id).single();
    return data?.warmup_settings;
  }).toEqual({ preset: 'quick', start: { lb: { squat: 95 } }, walkout: true });

  await openWarmups(page);
  await expect(warmupRows(page)).toContainText(['95 lb × 5', '105 lb × 5', '160 lb × 1']);
  await expect(warmupRows(page)).toHaveCount(3);
  await expect(page.getByText('Heavy walk-out (optional): 200 to 210 lb')).toBeVisible();
});

test('a 35 lb bar is used for the warm-ups and the plate counts', async ({ page, lifter }) => {
  await signIn(page, lifter);
  await page.goto('/more/equipment');
  await page.getByRole('radio', { name: '35 lb' }).click();
  await page.getByRole('button', { name: 'Save equipment' }).click();
  await expect(page.getByText('Equipment saved.')).toBeVisible();

  await openWarmups(page);
  await expect(warmupRows(page).first()).toContainText('35 lb × 10');
  // 75 lb on a 35 lb bar is 20 a side (10 + 10), not the 15 a 45 lb bar needs.
  await expect(warmupRows(page).nth(1)).toContainText('10 + 10 per side');
});

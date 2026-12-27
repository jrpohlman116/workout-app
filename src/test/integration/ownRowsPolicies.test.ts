import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { supabase } from '../../lib/supabase';
import {
  createTestUser,
  signInTestUser,
  signOutTestUser,
  generateTestEmail,
  waitForAuth,
} from './testHelpers';

/*
  Row-level security on progress_predictions and workout_templates
  (migration 20261227000000_optimize_rls_predictions_templates).

  Each user reads, adds, changes and deletes only their own rows. Another
  signed-in user sees none of them and can't change, delete or forge them.
*/

const TABLES = ['progress_predictions', 'workout_templates'] as const;
type Table = (typeof TABLES)[number];

const testPassword = 'TestPassword123!';

function newRow(table: Table, userId: string): Record<string, unknown> {
  return table === 'progress_predictions'
    ? { user_id: userId, lift_type: 'squat', prediction_cycle_1: 300, confidence_score: 50 }
    : { user_id: userId, lift_type: 'squat', program_variation: `rls-${Math.random().toString(36).slice(2)}`, exercises_data: [] };
}

function changed(table: Table): Record<string, unknown> {
  return table === 'progress_predictions' ? { prediction_cycle_1: 999 } : { exercises_data: [{ name: 'changed' }] };
}

async function signInAs(email: string) {
  await signOutTestUser();
  await signInTestUser(email, testPassword);
  await waitForAuth();
}

describe('Own-rows policies on progress_predictions and workout_templates', () => {
  let ownerEmail: string;
  let ownerId: string;
  let otherEmail: string;
  let otherId: string;

  beforeAll(async () => {
    otherEmail = generateTestEmail();
    otherId = (await createTestUser(otherEmail, testPassword)).user!.id;
    await signOutTestUser();

    ownerEmail = generateTestEmail();
    ownerId = (await createTestUser(ownerEmail, testPassword)).user!.id;
    await waitForAuth();
  });

  afterAll(async () => {
    for (const [email, id] of [[ownerEmail, ownerId], [otherEmail, otherId]]) {
      await signInAs(email);
      for (const table of TABLES) {
        await supabase.from(table).delete().eq('user_id', id);
      }
    }
    await signOutTestUser();
  });

  describe.each(TABLES)('%s', table => {
    it('lets a user read, add, change and delete their own rows', async () => {
      await signInAs(ownerEmail);

      const { data: inserted, error: insertError } = await supabase
        .from(table)
        .insert(newRow(table, ownerId))
        .select()
        .single();
      expect(insertError).toBeNull();
      expect(inserted.user_id).toBe(ownerId);

      const { data: read, error: readError } = await supabase.from(table).select('*').eq('id', inserted.id);
      expect(readError).toBeNull();
      expect(read).toHaveLength(1);

      const { data: updated, error: updateError } = await supabase
        .from(table)
        .update(changed(table))
        .eq('id', inserted.id)
        .select();
      expect(updateError).toBeNull();
      expect(updated).toHaveLength(1);

      const { data: deleted, error: deleteError } = await supabase.from(table).delete().eq('id', inserted.id).select();
      expect(deleteError).toBeNull();
      expect(deleted).toHaveLength(1);
    });

    it("hides another user's rows and blocks changing, deleting or forging them", async () => {
      await signInAs(ownerEmail);
      const { data: ownersRow, error } = await supabase.from(table).insert(newRow(table, ownerId)).select().single();
      expect(error).toBeNull();

      await signInAs(otherEmail);

      const { data: seen, error: readError } = await supabase.from(table).select('*').eq('id', ownersRow.id);
      expect(readError).toBeNull();
      expect(seen).toHaveLength(0);

      const { data: listed } = await supabase.from(table).select('id');
      expect(listed?.some(r => r.id === ownersRow.id)).toBe(false);

      const { data: updated } = await supabase.from(table).update(changed(table)).eq('id', ownersRow.id).select();
      expect(updated ?? []).toHaveLength(0);

      const { data: deleted } = await supabase.from(table).delete().eq('id', ownersRow.id).select();
      expect(deleted ?? []).toHaveLength(0);

      const { error: forgeError } = await supabase.from(table).insert(newRow(table, ownerId));
      expect(forgeError).not.toBeNull();

      // Can't hand one of their own rows to the owner either.
      const { data: mine } = await supabase.from(table).insert(newRow(table, otherId)).select().single();
      const { error: reassignError } = await supabase.from(table).update({ user_id: ownerId }).eq('id', mine.id);
      expect(reassignError).not.toBeNull();

      // The owner's row is still there, unchanged.
      await signInAs(ownerEmail);
      const { data: after } = await supabase.from(table).select('*').eq('id', ownersRow.id).single();
      expect(after).toEqual(ownersRow);
    });

    it('shows nothing to a signed-out visitor', async () => {
      await signOutTestUser();
      const { data } = await supabase.from(table).select('id');
      expect(data ?? []).toHaveLength(0);
    });
  });
});

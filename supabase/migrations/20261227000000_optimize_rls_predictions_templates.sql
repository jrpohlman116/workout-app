/*
  Faster row-level security on progress_predictions and workout_templates.

  Supabase's performance advisor (auth_rls_initplan) flags these 8 policies:
  each calls auth.uid() bare, so Postgres runs it again for every row it checks.
  Wrapping it as (select auth.uid()) lets Postgres run it once per query.

  Each policy keeps its name, command, role (authenticated) and meaning:
  a user can still read, add, change and delete only rows where user_id is
  their own id. ALTER POLICY changes only the expressions.
*/

-- progress_predictions --------------------------------------------------------

ALTER POLICY "Users can read own progress predictions"
  ON progress_predictions
  USING ((select auth.uid()) = user_id);

ALTER POLICY "Users can insert own progress predictions"
  ON progress_predictions
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "Users can update own progress predictions"
  ON progress_predictions
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "Users can delete own progress predictions"
  ON progress_predictions
  USING ((select auth.uid()) = user_id);

-- workout_templates -----------------------------------------------------------

ALTER POLICY "Users can read own workout templates"
  ON workout_templates
  USING ((select auth.uid()) = user_id);

ALTER POLICY "Users can insert own workout templates"
  ON workout_templates
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "Users can update own workout templates"
  ON workout_templates
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "Users can delete own workout templates"
  ON workout_templates
  USING ((select auth.uid()) = user_id);

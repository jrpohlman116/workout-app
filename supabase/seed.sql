-- Local stack only (`supabase start`): the daily sync job from the migrations
-- points at the hosted project, so it's switched off here.
select cron.unschedule('integrations-daily-sync');

-- Deletes what has expired, every minute. The privacy page promises these times.
-- Supabase has pg_cron. PGlite, used by the tests, does not.
create extension if not exists pg_cron;

select cron.schedule('cleanup', '* * * * *', $$
  delete from app.sessions where expires_at < now();
  delete from app.rate_limits where expires_at < now();
  delete from app.tallies where expires_at < now();
  delete from app.admin_sessions where expires_at < now();
  delete from app.conversations where updated_at < now() - interval '30 days';
  delete from app.neurons where day < current_date - 2;
$$);

-- A job of its own: the statements of one job run in one transaction, so a problem with this
-- history must not stop the deletes above.
select cron.schedule('cleanup-history', '0 * * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '1 day';
$$);

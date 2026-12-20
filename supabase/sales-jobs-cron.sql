-- Collects new remote jobs every hour. Run once in the Supabase SQL editor, after sales-reminder-cron.sql.
-- Nothing to fill in: it uses the same site address and secret as the Sales reminders.

select cron.schedule(
  'sales-jobs',
  '7 * * * *',
  $$
  select net.http_post(
    url := (
      select replace(decrypted_secret, '/api/sales/reminders', '/api/sales/jobs')
      from vault.decrypted_secrets where name = 'sales_reminder_url'
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sales_reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

-- To stop it: select cron.unschedule('sales-jobs');

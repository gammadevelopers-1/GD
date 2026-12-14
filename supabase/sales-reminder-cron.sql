-- Sends the Sales reminders: calls, missing notes, follow-ups. Also keeps Google Calendar in step. Run once in the Supabase SQL editor.
-- First replace both values below. The secret must match NOTIFICATIONS_CRON_SECRET on the site.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://REPLACE-WITH-SITE-DOMAIN/api/sales/reminders', 'sales_reminder_url');
select vault.create_secret('REPLACE-WITH-CRON-SECRET', 'sales_reminder_secret');

select cron.schedule(
  'sales-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sales_reminder_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sales_reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- To stop it: select cron.unschedule('sales-reminders');

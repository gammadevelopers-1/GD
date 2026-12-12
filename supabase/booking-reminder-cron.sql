-- Sends the meeting day reminders. Run once in the Supabase SQL editor.
-- First replace both values below. The secret must match NOTIFICATIONS_CRON_SECRET on the site.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://REPLACE-WITH-SITE-DOMAIN/api/booking/reminders', 'booking_reminder_url');
select vault.create_secret('REPLACE-WITH-CRON-SECRET', 'booking_reminder_secret');

select cron.schedule(
  'booking-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'booking_reminder_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'booking_reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- To stop it: select cron.unschedule('booking-reminders');

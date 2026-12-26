# Gamma Developers Website + Internal Platform

One Next.js application containing Gamma's public marketing site, owner-only CMS boundary, and private operating platform.

## Application boundaries

- `/` is the public marketing site in `app/(marketing)`.
- `/login` is the private account entry point in `app/(auth)`.
- `/dashboard`, `/projects`, `/people`, `/clients`, and `/cms` are in `app/(admin)` and use a completely separate shell.
- `cms_` database tables may publish selected rows to the website.
- `app_` database tables are internal and grant no anonymous access.

The `proxy.ts` file performs the initial session gate. It is not the data-security boundary: server-only data functions verify the user, and Supabase Row Level Security is the final enforcement layer.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Add the OpenAI key used by the public audit and the Supabase project URL/publishable key.
3. Apply `supabase/migrations/202608120001_internal_platform_foundation.sql` to the shared Supabase project.
4. Create the two owner accounts in Supabase Auth, then promote them in the SQL editor:

   ```sql
   update public.app_profiles
   set role = 'owner'
   where id in (
     select id from auth.users
     where email in ('first-owner@gammadevelopers.ai', 'second-owner@gammadevelopers.ai')
   );
   ```

5. Replace the example addresses above with the real owner emails.
6. Run `npm install`.
7. Run `npm run dev` and open `http://localhost:3000`.

The migration intentionally does not create a credentials/secrets table. The product brief requires secrets to be built last, with a dedicated encryption and audit design.

## Meeting calendar

- `/book` is the public calendar. The questions come first, then the day and time in the guest's own time zone.
- `/book/manage/<token>` is the private link in each email, used to reschedule or cancel.
- `/super-admin` has the meetings, the calendar settings and the questions. It needs an owner login unless `SUPER_ADMIN_OPEN=true`.

To try it on a laptop without any keys, put this in `.env.local`:

```
SUPER_ADMIN_OPEN=true
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329
SUPABASE_SECRET_KEY=local
RESEND_BASE_URL=http://localhost:54329
RESEND_API_KEY=local
NOTIFICATIONS_FROM=Gamma Developers <hello@example.com>
NOTIFICATIONS_CRON_SECRET=local
```

Run `npm run dev:booking` in one terminal and `npm run dev` in another. Emails are not really sent, they show up at `http://localhost:54329/outbox`.

To go live:

1. Apply `supabase/migrations/202612120001_meeting_booking.sql`. Until then `/book` keeps showing Calendly.
2. Set `RESEND_API_KEY`, `NOTIFICATIONS_FROM` and `NOTIFICATIONS_CRON_SECRET` on the host. The sender must be on the domain verified in Resend, `gammadevelopers.ai`.
3. Fill in and run `supabase/booking-reminder-cron.sql` for the meeting day reminders.
4. Add the meeting link and the notification emails in `/super-admin/calendar`.

`npm run test:booking` checks the time zones, the free times and the database rules.

## Sales

Everything about a prospect on one page, from the first LinkedIn message to the close. It lives under `/sales` in the portal.

- Owners see all of it and give others access in Sales settings, under Who has access.
- A call cannot be booked without the context, and cannot be closed without notes and one next step.
- Calls booked here and on `/book` share one calendar, so a slot is never taken twice.

To try it on a laptop, run `npm run dev:portal`. It starts its own database with made up leads, a fake inbox and a fake Google Calendar, and prints the logins. Nothing reaches the live site and no real emails go out. To get real emails in your own inbox, put `PORTAL_REAL_EMAIL_TO=you@example.com` in `.env.local` next to the Resend key; everyone else's mail stays on the laptop. Add `-- --reset` to start clean.

To try it with a real Google Calendar, add `http://localhost:3000/api/sales/google/callback` to the same Google keys, put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and run `npm run dev:portal -- --google`. It has its own empty database, so no made up calls land in the calendar.

To go live:

1. Apply every `supabase/migrations/202612*_sales*.sql` file in name order, from `202612140001_sales.sql` to `202612200001_sales_jobs.sql`.
2. The host makes the Google keys with the same Google account whose calendar is used. Open https://console.cloud.google.com/auth/overview/personal, pick Web application and add the redirect `https://<site>/api/sales/google/callback`. Then turn on the Google Calendar API in that project. An External app works too, but it must be published, in testing mode Google ends the login after 7 days.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `CREDENTIAL_ENCRYPTION_KEYS` on the host.
4. The host opens Sales, Calendar, and connects Google Calendar.
5. In Settings, Google Calendar, add the people who get meeting emails. Each email goes out only after Google Calendar has the meeting. With nobody added, they go to the connected Gmail account.
6. Fill in and run `supabase/sales-reminder-cron.sql` for the reminders.
7. Run `npm run push:key` and set the result as `PUSH_PRIVATE_KEY` on the host. Each person then turns notifications on once per device, from the bell. iPhones need the portal added to the home screen first.
8. Run `supabase/sales-jobs-cron.sql` to collect remote jobs every hour. Set `JSEARCH_API_KEY` on the host to get LinkedIn, Indeed and Wellfound jobs too. `HIMALAYAS_API_KEY` is optional, it only allows more requests.

### Remote jobs

Sales, Jobs lists remote software jobs for the US, UK, EU and worldwide. Apply opens the posting on its own site.

- Himalayas: their free jobs API. The apply link must stay as they send it and their name must be shown.
- We Work Remotely and Jobspresso: their public feeds. Every link goes to their own page.
- YC startups: the public hiring pages of YC companies, the same companies as on Work at a Startup. `npm run jobs:yc` finds new companies and takes about 6 minutes.
- LinkedIn, Indeed and Wellfound do not allow reading their sites directly. Their jobs come from Google's job search through JSearch, once a day, 6 searches a day with 10 jobs each. Google has Indeed jobs for the US only. The free plan has 200 searches a month. Without a key these three are skipped.
- The page also has a ready made search on each of these four sites.
- Jobs leave the list when they expire or after 30 days, YC startups after 90. LinkedIn, Indeed and Wellfound jobs also leave 14 days after the search last showed them. A YC job also leaves 2 days after the company takes it down. The same job on two sites is listed once.

`npm run test:sales` checks access, booking with context, lead notes, meeting emails, marking meetings done, action items, the bell, phone notifications, the stage rules, imports, LinkedIn profiles, archived and deleted campaigns, reminders and remote jobs.

## Permission model

- Owners can access all release-one records.
- Members see projects only when present in `app_project_members`.
- A member sees only their own employment and document records.
- Finance can read invoices, client context, project context, and project financials; it cannot read HR documents or technical details.
- Project value lives in `app_project_financials`, never in `app_projects`, preventing it from appearing in member project queries.
- Employee documents are stored in the private `app-private-documents` bucket.
- Internal records are archived with `archived_at`; authenticated users receive no delete grant.

Before real employee or client data is entered, verify the RLS matrix with separate owner, member, finance, and anonymous sessions by calling the Supabase Data API directly. UI visibility is not a security test.

## Checks

Run `npm run check` for lint and TypeScript validation, and `npm run build` for a production webpack build. Webpack is selected because the current Node 26 development environment prevents Turbopack's CSS worker from binding its local port.

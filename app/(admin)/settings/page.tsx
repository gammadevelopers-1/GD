import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/admin/back-link";
import { SettingsIndex } from "@/components/admin/profile/settings-index";
import {
  AppPanel,
  PushPanel,
  SessionsPanel,
  UserSessionsPanel,
} from "@/components/admin/profile/settings-panels";
import { PeopleSettingsForm } from "@/components/admin/employees/people-settings";
import { PasswordForm } from "@/components/admin/profile/password-form";
import { FollowDays } from "@/components/admin/sales/follow-days";
import { GoogleSettings } from "@/components/admin/sales/google-panel";
import { MeetingEmails } from "@/components/admin/sales/meeting-emails";
import { PageHeading } from "@/components/admin/page-heading";
import { ReportTimeForm } from "@/components/admin/performance/report-time";
import { PanelSkeleton } from "@/components/admin/skeletons";
import { getPeopleSettings } from "@/data/attendance";
import { requireViewer } from "@/data/auth";
import { getReportTime } from "@/data/performance";
import { getAllSessions, getMySessions } from "@/data/sessions";
import { getSalesAccess, getSalesOptions } from "@/data/sales";
import { PANEL } from "@/lib/admin-ui";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import { SETTINGS, type Setting } from "@/lib/settings/pages";
import { canSee } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [viewer, params, access] = await Promise.all([
    requireViewer(),
    searchParams,
    getSalesAccess(),
  ]);
  const mine = SETTINGS.filter(
    (item) =>
      !item.needs ||
      (item.needs === "sales" ? access.setup : canSee(viewer, item.needs)),
  );
  const page = mine.find((item) => item.tab && item.tab === params.tab);

  if (!page) {
    if (params.tab) redirect("/settings");
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeading title="Settings" />
        <SettingsIndex items={mine} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/settings" className="mb-3">
        Settings
      </BackLink>
      <PageHeading title={page.title} />
      <Suspense fallback={<PanelSkeleton lines={4} />}>
        <SettingBody
          tab={page.tab}
          google={
            params.google && params.google in CONNECT_MESSAGES
              ? (params.google as ConnectMessage)
              : null
          }
        />
      </Suspense>
    </div>
  );
}

async function SettingBody({
  tab,
  google,
}: {
  tab: Setting["tab"];
  google: ConnectMessage | null;
}) {
  if (tab === "security")
    return (
      <div className={cn(PANEL, "p-5")}>
        <PasswordForm />
      </div>
    );
  if (tab === "notifications") return <PushPanel />;
  if (tab === "app") return <AppPanel />;
  if (tab === "sessions")
    return <SessionsPanel sessions={await getMySessions()} />;
  if (tab === "people")
    return <UserSessionsPanel people={await getAllSessions()} />;

  if (tab === "employees") {
    const settings = await getPeopleSettings();
    return (
      <PeopleSettingsForm key={JSON.stringify(settings)} settings={settings} />
    );
  }

  if (tab === "report") {
    const saved = await getReportTime();
    return (
      <ReportTimeForm
        key={`${saved.day} ${saved.time}`}
        saved={saved}
        today={todayDay()}
      />
    );
  }

  const options = await getSalesOptions();
  const { followDays, notifyEmails } = options.settings;
  return (
    <div data-sales>
      {tab === "google" ? (
        <GoogleSettings options={options} result={google} />
      ) : tab === "meeting-emails" ? (
        <MeetingEmails
          key={(notifyEmails ?? []).join()}
          emails={notifyEmails ?? []}
        />
      ) : (
        <FollowDays key={(followDays ?? []).join()} days={followDays ?? []} />
      )}
    </div>
  );
}

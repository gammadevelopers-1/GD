import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/admin/page-heading";
import { SettingsWorkspace } from "@/components/admin/profile/settings-panels";
import { FollowDays } from "@/components/admin/sales/follow-days";
import { GoogleSettings } from "@/components/admin/sales/google-panel";
import { MeetingEmails } from "@/components/admin/sales/meeting-emails";
import { PanelSkeleton } from "@/components/admin/skeletons";
import { requireViewer, type Viewer } from "@/data/auth";
import { getMyProfile } from "@/data/profile";
import { getAllSessions, getMySessions } from "@/data/sessions";
import { getSalesAccess, getSalesOptions } from "@/data/sales";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";

export const metadata = { title: "Settings · Internal platform" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [viewer, params] = await Promise.all([requireViewer(), searchParams]);

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeading title="Settings" />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsBody
          viewer={viewer}
          tab={params.tab}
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

async function SettingsBody({
  viewer,
  tab,
  google,
}: {
  viewer: Viewer;
  tab?: string;
  google: ConnectMessage | null;
}) {
  const isOwner = viewer.role === "owner";
  const [profile, sessions, people, sales] = await Promise.all([
    getMyProfile(viewer),
    getMySessions(),
    isOwner ? getAllSessions() : null,
    getSalesAccess().then((access) =>
      access.setup ? getSalesOptions().catch(() => null) : null,
    ),
  ]);
  if (!profile) notFound();

  return (
    <SettingsWorkspace
      profile={profile}
      sessions={sessions}
      people={people}
      tab={tab}
      calendar={
        sales ? (
          <div data-sales className="space-y-4">
            <GoogleSettings options={sales} result={google} />
            <MeetingEmails emails={sales.settings.notifyEmails ?? []} />
            {sales.settings.followDays ? (
              <FollowDays days={sales.settings.followDays} />
            ) : null}
          </div>
        ) : null
      }
    />
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-4" aria-busy role="status">
      <span className="sr-only">Loading settings</span>
      <PanelSkeleton lines={4} />
      <PanelSkeleton lines={3} />
      <PanelSkeleton lines={5} />
    </div>
  );
}

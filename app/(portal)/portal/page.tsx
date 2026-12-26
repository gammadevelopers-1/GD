import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPortalProjects, requirePortalAccess } from "@/data/portal";
import { getClientWork } from "@/data/project-clients";
import { getChatPeople, getMessages } from "@/data/team-chat";
import { ClientScreen } from "@/components/portal/work/client-screen";
import { PortalProjectCard } from "@/components/portal/portal-project-card";
import { PortalTopBar } from "@/components/portal/portal-header";
import { channelRoom } from "@/lib/chat/messages";
import { isUuid } from "@/lib/projects/validation";
import { readTheme, THEME_COOKIE } from "@/lib/theme";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Your project" };

async function getChat(channelId: string | null) {
  if (!channelId) return null;
  const [{ messages, hasEarlier }, people] = await Promise.all([
    getMessages(channelId),
    getChatPeople(channelRoom(channelId)),
  ]);
  return { id: channelId, messages, hasEarlier, people };
}

export default async function PortalIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const viewer = await requirePortalAccess();
  const { project: asked } = await searchParams;
  const [work, projects] = await Promise.all([
    getClientWork(asked && isUuid(asked) ? asked : null),
    getPortalProjects(),
  ]);

  if (work.project) {
    const [chat, cookieStore] = await Promise.all([
      getChat(work.channelId),
      cookies(),
    ]);
    return (
      <ClientScreen
        key={work.project.id}
        me={viewer.id}
        project={work.project}
        work={work}
        today={todayDay()}
        chat={chat}
        older={projects.map(({ publicId, name }) => ({ id: publicId, name }))}
        theme={readTheme(cookieStore.get(THEME_COOKIE)?.value)}
      />
    );
  }

  if (projects.length === 1) redirect(`/portal/${projects[0].publicId}`);

  return (
    <>
      <PortalTopBar viewer={viewer} />

      <div className="mx-auto max-w-[1480px] min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
        <section className="panel-dark overflow-hidden rounded-[20px] border border-black/[0.07] px-4 py-5 text-white sm:px-6">
          <span className="font-mono text-[10px] tracking-[0.18em] text-white/35 uppercase">
            Your projects
          </span>
          <h1 className="font-display mt-2 text-2xl font-semibold tracking-[-0.045em]">
            {viewer.fullName}
          </h1>
        </section>

        <div className="mt-4">
          {projects.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <li key={project.publicId}>
                  <PortalProjectCard project={project} />
                </li>
              ))}
            </ul>
          ) : (
            <section className="card-surface rounded-2xl border border-black/[0.06] p-5">
              <p className="text-sm text-black/45">
                Nothing is shared with this account yet.
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCampaigns } from "@/data/hiring";
import { getPortalProjects, requirePortalAccess } from "@/data/portal";
import { getClientWork } from "@/data/project-clients";
import { PortalProjectCard } from "@/components/portal/portal-project-card";
import { PortalTopBar } from "@/components/portal/portal-header";
import { clientPage } from "@/lib/clients/pages";
import { isUuid } from "@/lib/projects/validation";
import { metaLine } from "@/lib/hiring/fields";

export const metadata: Metadata = { title: "Your project" };

export default async function PortalIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const viewer = await requirePortalAccess();
  const { project: asked } = await searchParams;
  const [work, projects, campaigns] = await Promise.all([
    getClientWork(asked && isUuid(asked) ? asked : null),
    getPortalProjects(),
    // Hiring campaigns this person was given: the row rules return only those.
    getCampaigns({ personId: viewer.id, manages: false }),
  ]);

  if (work.project) redirect(clientPage(work.project.id));
  if (projects.length === 1 && !campaigns.length)
    redirect(`/portal/${projects[0].publicId}`);

  return (
    <>
      <PortalTopBar viewer={viewer} />

      <div className="mx-auto max-w-[1480px] min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
        <section className="panel-dark overflow-hidden rounded-[20px] border border-black/[0.07] px-4 py-5 text-white sm:px-6">
          <span className="font-mono text-[10px] tracking-[0.18em] text-white/35 uppercase">
            {projects.length || !campaigns.length
              ? "Your projects"
              : "Shared with you"}
          </span>
          <h1 className="font-display mt-2 text-2xl font-semibold tracking-[-0.045em]">
            {viewer.fullName}
          </h1>
        </section>

        {campaigns.length ? (
          <section className="mt-4">
            <h2 className="mb-2 px-1 font-mono text-[10px] tracking-[0.18em] text-black/40 uppercase">
              Hiring
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {campaigns.map((campaign) => (
                <li key={campaign.id}>
                  <Link
                    href={`/portal/hiring/${campaign.id}`}
                    className="card-surface focus-visible:ring-brand/45 block rounded-2xl border border-black/[0.06] p-5 transition hover:border-black/[0.14] focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <p className="font-display truncate text-lg font-semibold tracking-[-0.03em]">
                      {campaign.title}
                    </p>
                    <p className="mt-0.5 truncate text-[13px] text-black/45">
                      {metaLine([campaign.location, campaign.workType]) ||
                        "Applicants"}
                    </p>
                    <p className="mt-4 text-[13px] text-black/60">
                      {campaign.applications}{" "}
                      {campaign.applications === 1 ? "applicant" : "applicants"}
                      {campaign.fresh ? (
                        <span className="text-gd-green-ink font-medium">
                          {" "}
                          · {campaign.fresh} new
                        </span>
                      ) : null}
                      {campaign.isOpen ? "" : " · closed"}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div
          className={campaigns.length && !projects.length ? "hidden" : "mt-4"}
        >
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

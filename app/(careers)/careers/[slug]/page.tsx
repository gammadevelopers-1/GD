import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronDown } from "lucide-react";

import { ApplyForm } from "@/components/gamma/apply-form";
import {
  CareersCard,
  CareersScreen,
  RoleText,
} from "@/components/gamma/careers-hero";
import { getPublicRole } from "@/data/hiring";
import { careers } from "@/lib/content/careers";
import { formToken } from "@/lib/hiring/server";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

const { hero, role: copy } = careers;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const role = await getPublicRole(slug);
  if (!role) return { title: "Careers", robots: { index: false } };
  const about = role.about.replace(/\s+/g, " ").trim();
  return pageMeta({
    title: `${role.title} · Careers`,
    description:
      about.length > 155
        ? `${about.slice(0, 152)}...`
        : about || `Apply for ${role.title} at Gamma Developers.`,
    path: `/careers/${role.slug}`,
  });
}

export default async function RolePage({ params }: Props) {
  const { slug } = await params;
  const role = await getPublicRole(slug);
  if (!role) notFound();

  return (
    <CareersScreen>
      <div className="grid w-full items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
        <div className="min-w-0">
          {/* The eyebrow is the way back: one line, not two. */}
          <Link
            href="/careers"
            aria-label={copy.back}
            className="t-eyebrow text-dim-dark hover:text-dark-head group inline-flex items-center gap-3 transition-colors duration-200"
          >
            <ArrowLeft
              aria-hidden
              className="text-brand size-3.5 transition-transform duration-200 group-hover:-translate-x-0.5"
            />
            {hero.eyebrow}
          </Link>
          <h1
            className={`font-display text-dark-head mt-4 leading-[0.94] font-bold tracking-[-0.05em] text-balance uppercase ${
              role.title.length > 26
                ? "text-[clamp(30px,min(3.8vw,6.2vh),56px)]"
                : "text-[clamp(34px,min(5.2vw,8.5vh),76px)]"
            }`}
          >
            {role.title}
          </h1>

          {role.location || role.workType ? (
            <p className="text-dark-body mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] leading-6">
              {[role.location, role.workType]
                .filter(Boolean)
                .map((item, index) => (
                  <span key={item} className="flex items-center gap-3">
                    {index ? (
                      <span
                        aria-hidden
                        className="bg-brand size-1 rounded-full"
                      />
                    ) : null}
                    {item}
                  </span>
                ))}
            </p>
          ) : null}

          {role.about ? (
            <>
              {/* Room for it beside the form on a wide screen; folded away on a phone. */}
              <div className="mt-6 hidden max-h-[46dvh] [scrollbar-width:thin] overflow-y-auto [mask-image:linear-gradient(to_bottom,#000_86%,transparent)] pr-3 pb-6 lg:block">
                <RoleText text={role.about} />
              </div>
              <details className="group border-dark-line mt-6 rounded-[14px] border bg-white/[0.03] lg:hidden">
                <summary className="text-dark-head flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-medium [&::-webkit-details-marker]:hidden">
                  {copy.about}
                  <ChevronDown
                    aria-hidden
                    className="text-dim-dark size-4 transition-transform duration-200 group-open:rotate-180"
                  />
                </summary>
                <div className="px-4 pb-4">
                  <RoleText text={role.about} />
                </div>
              </details>
            </>
          ) : null}
        </div>

        {role.isOpen ? (
          <CareersCard className="p-5 sm:p-[clamp(20px,2.2vw,28px)] [@media(max-height:760px)]:p-5">
            <h2 className="text-dark-head text-[19px] leading-6 font-semibold tracking-[-0.02em]">
              {copy.applyHeading}
            </h2>
            <p className="text-dim-dark mt-1 hidden text-[13.5px] leading-5 sm:block">
              {copy.applyLead}
            </p>
            <div className="mt-4 sm:mt-5 [@media(max-height:760px)]:mt-4">
              <ApplyForm
                campaignId={role.id}
                token={formToken(role.id)}
                question={role.question}
              />
            </div>
          </CareersCard>
        ) : (
          <CareersCard className="p-[clamp(22px,2.6vw,32px)]">
            <h2 className="text-dark-head text-[19px] leading-6 font-semibold tracking-[-0.02em]">
              {copy.closed.title}
            </h2>
            <p className="text-dark-body mt-2 text-[14px] leading-[1.6]">
              {copy.closed.body}
            </p>
            <Link
              href="/careers"
              className="bg-brand text-ink hover:bg-brand-hover mt-6 inline-flex h-11 items-center rounded-[12px] px-5 text-[14px] font-semibold transition-colors duration-200"
            >
              {copy.closed.cta}
            </Link>
          </CareersCard>
        )}
      </div>
    </CareersScreen>
  );
}

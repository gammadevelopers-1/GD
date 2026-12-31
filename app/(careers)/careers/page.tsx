import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import {
  CareersCard,
  CareersScreen,
  Eyebrow,
} from "@/components/gamma/careers-hero";
import { getOpenRoles } from "@/data/hiring";
import { careers } from "@/lib/content/careers";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

const { hero, roles } = careers;

export const metadata: Metadata = pageMeta({
  title: "Careers",
  description: hero.lead,
  path: "/careers",
});

export default async function CareersPage() {
  const open = await getOpenRoles();

  return (
    <CareersScreen>
      <div className="grid w-full items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-16">
        <div className="min-w-0">
          <Eyebrow>{hero.eyebrow}</Eyebrow>
          <h1 className="font-display mt-5 text-[clamp(40px,6vw,88px)] leading-[0.92] font-bold tracking-[-0.05em] uppercase">
            <span className="text-dark-head block">{hero.heading.one}</span>
            <span className="text-brand block">{hero.heading.two}</span>
          </h1>
          <p className="text-dark-body mt-6 max-w-[46ch] text-[16px] leading-[1.6] text-pretty">
            {hero.lead}
          </p>
        </div>

        <CareersCard className="overflow-hidden">
          <div className="border-dark-line flex items-baseline justify-between border-b px-6 py-4">
            <h2 className="text-dark-head text-[15px] font-semibold tracking-[-0.01em]">
              {roles.heading}
            </h2>
            <span className="text-dim-dark text-[13px] tabular-nums">
              {open.length}
            </span>
          </div>

          {open.length ? (
            <ul className="divide-dark-line max-h-[58dvh] [scrollbar-width:thin] divide-y overflow-y-auto">
              {open.map((role) => (
                <li key={role.slug}>
                  <Link
                    href={`/careers/${role.slug}`}
                    className="group flex items-center justify-between gap-5 px-6 py-4 transition-colors duration-200 hover:bg-white/[0.035]"
                  >
                    <div className="min-w-0">
                      <h3 className="text-dark-head group-hover:text-brand truncate text-[16px] font-semibold tracking-[-0.015em] transition-colors duration-200">
                        {role.title}
                      </h3>
                      {role.location || role.workType ? (
                        <p className="text-dim-dark mt-0.5 truncate text-[13px]">
                          {[role.location, role.workType]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                    <ArrowRight
                      aria-hidden
                      className="text-dim-dark group-hover:text-brand size-4 shrink-0 transition-[color,transform] duration-200 group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-6 py-6">
              <p className="text-dark-head text-[15px] font-medium">
                {roles.none.title}
              </p>
              <p className="text-dim-dark mt-1.5 text-[13.5px] leading-[1.55]">
                {roles.none.body}
              </p>
            </div>
          )}
        </CareersCard>
      </div>
    </CareersScreen>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Globe, UserRound, Video } from "lucide-react";

import { BrandLogo } from "@/components/common/brand-logo";
import { DocView } from "@/components/portal/doc-view";
import { Button } from "@/components/ui/button";
import { getSharedBrief } from "@/data/sales-share";
import { PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { docIsEmpty, readDoc } from "@/lib/sales/brief";
import { briefDescription, briefFacts, briefPath } from "@/lib/sales/share";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const HIDDEN = { index: false, follow: false } as const;

export async function generateMetadata({
  params,
}: PageProps<"/brief/[token]">): Promise<Metadata> {
  const { token } = await params;
  const brief = await getSharedBrief(token);
  if (!brief) return { title: "Link turned off", robots: HIDDEN };

  const { title } = briefFacts(brief);
  const description = briefDescription(brief);
  const image = `${briefPath(token)}/preview`;
  return {
    title,
    description,
    robots: HIDDEN,
    referrer: "no-referrer",
    openGraph: {
      type: "website",
      siteName: "Gamma Developers",
      title,
      description,
      url: briefPath(token),
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

function countFiles(node: { type?: string; content?: unknown[] }): number {
  const own = node.type === "attachment" ? 1 : 0;
  return (
    own +
    (node.content ?? []).reduce<number>(
      (sum, child) => sum + countFiles(child as typeof node),
      0,
    )
  );
}

export default async function SharedBriefPage({
  params,
}: PageProps<"/brief/[token]">) {
  const { token } = await params;
  const brief = await getSharedBrief(token);
  if (!brief) notFound();

  const facts = briefFacts(brief);
  const doc = readDoc(brief.brief);
  const files = countFiles(doc);
  const ended = new Date(brief.endsAt).getTime() <= new Date().getTime();
  const canJoin = brief.status === "booked" && !ended && brief.meetUrl;
  const pill =
    brief.status === "cancelled"
      ? { label: "Cancelled", tone: TONE_SOFT.danger }
      : brief.status === "done"
        ? { label: "Done", tone: TONE_SOFT.ok }
        : brief.status === "no_show"
          ? { label: "No show", tone: TONE_SOFT.danger }
          : ended
            ? { label: "Ended", tone: TONE_SOFT.muted }
            : null;

  return (
    <main className="bg-gd-light-background min-h-dvh px-4 pt-5 pb-12 sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-[760px]">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Gamma Developers" className="shrink-0">
            <BrandLogo tone="dark" className="h-[18px] w-auto" priority />
          </Link>
          <Button
            asChild
            variant="admin-secondary"
            size="admin-sm"
            className="text-[12.5px]"
          >
            <Link href={`/sales/meetings/${brief.id}`}>Open in portal</Link>
          </Button>
        </header>

        <section className="mt-9 sm:mt-12">
          <p className="font-mono text-[10px] tracking-[0.16em] text-black/40 uppercase">
            Before the meeting
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-gd-light-headline text-[1.85rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words sm:text-[2.5rem]">
              {facts.title}
            </h1>
            {pill ? (
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11.5px] font-semibold",
                  pill.tone,
                )}
              >
                {pill.label}
              </span>
            ) : null}
          </div>
          {facts.role ? (
            <p className="mt-2 text-[15px] text-black/60">{facts.role}</p>
          ) : null}

          <ul className="mt-5 space-y-2 text-[14px] text-black/75 tabular-nums">
            <li className="flex items-start gap-2.5">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-black/40" />
              <span>
                <span className="font-semibold text-black/85">{facts.day}</span>
                , {facts.time} time
              </span>
            </li>
            {facts.theirs ? (
              <li className="flex items-start gap-2.5">
                <Globe className="mt-0.5 size-4 shrink-0 text-black/40" />
                <span>{facts.theirs} for them</span>
              </li>
            ) : null}
            {facts.host ? (
              <li className="flex items-start gap-2.5">
                <UserRound className="mt-0.5 size-4 shrink-0 text-black/40" />
                <span>Host: {facts.host}</span>
              </li>
            ) : null}
          </ul>

          {canJoin ? (
            <Button
              asChild
              variant="admin-cta"
              size="admin-lg"
              data-button-fill
              className="mt-6"
            >
              <a href={brief.meetUrl!} target="_blank" rel="noreferrer">
                <Video className="size-4" />
                Join Google Meet
              </a>
            </Button>
          ) : null}
        </section>

        <article
          className={cn(PANEL, "mt-7 bg-white px-5 py-6 sm:px-9 sm:py-8")}
        >
          {docIsEmpty(doc) ? (
            <p className="text-[14px] text-black/50">Nothing written yet.</p>
          ) : (
            <DocView doc={doc} />
          )}
          {files ? (
            <p className="mt-6 border-t border-black/[0.07] pt-4 text-[13px] text-black/55">
              {files === 1 ? "1 file is" : `${files} files are`} in the portal.
            </p>
          ) : null}
        </article>
      </div>
    </main>
  );
}

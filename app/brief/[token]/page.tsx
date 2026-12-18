import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock, Globe, UserRound, Video } from "lucide-react";

import {
  HIDDEN,
  SharedFacts,
  SharedPage,
  SharedTitle,
} from "@/components/admin/sales/shared-page";
import { Button } from "@/components/ui/button";
import { getSharedBrief } from "@/data/sales-share";
import { TONE_SOFT } from "@/lib/admin-ui";
import { readDoc } from "@/lib/sales/brief";
import {
  briefDescription,
  briefFacts,
  briefPath,
  countFiles,
} from "@/lib/sales/share";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ICON = "mt-0.5 size-4 shrink-0 text-black/40";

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

export default async function SharedBriefPage({
  params,
}: PageProps<"/brief/[token]">) {
  const { token } = await params;
  const brief = await getSharedBrief(token);
  if (!brief) notFound();

  const facts = briefFacts(brief);
  const doc = readDoc(brief.brief);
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
    <SharedPage
      kind="meeting"
      portalHref={`/sales/meetings/${brief.id}`}
      eyebrow="Before the meeting"
      doc={doc}
      files={countFiles(doc)}
    >
      <SharedTitle
        title={facts.title}
        role={facts.role}
        pill={
          pill ? (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11.5px] font-semibold",
                pill.tone,
              )}
            >
              {pill.label}
            </span>
          ) : null
        }
      />
      <SharedFacts
        items={[
          {
            icon: <CalendarClock className={ICON} />,
            content: (
              <>
                <span className="font-semibold text-black/85">{facts.day}</span>
                , {facts.time} time
              </>
            ),
          },
          ...(facts.theirs
            ? [
                {
                  icon: <Globe className={ICON} />,
                  content: `${facts.theirs} for them`,
                },
              ]
            : []),
          ...(facts.host
            ? [
                {
                  icon: <UserRound className={ICON} />,
                  content: `Host: ${facts.host}`,
                },
              ]
            : []),
        ]}
      />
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
    </SharedPage>
  );
}

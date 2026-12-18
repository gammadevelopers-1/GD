import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock, MapPin, UserRound } from "lucide-react";

import {
  HIDDEN,
  SharedFacts,
  SharedPage,
  SharedTitle,
} from "@/components/admin/sales/shared-page";
import { getSharedNotes } from "@/data/sales-share";
import {
  notesDescription,
  notesFacts,
  notesPath,
  sharedNotesDoc,
} from "@/lib/sales/share";

export const dynamic = "force-dynamic";

const ICON = "mt-0.5 size-4 shrink-0 text-black/40";

export async function generateMetadata({
  params,
}: PageProps<"/notes/[token]">): Promise<Metadata> {
  const { token } = await params;
  const lead = await getSharedNotes(token);
  if (!lead) return { title: "Link turned off", robots: HIDDEN };

  const { title } = notesFacts(lead);
  const description = notesDescription(lead) || "Notes on this lead.";
  const image = `${notesPath(token)}/preview`;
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
      url: notesPath(token),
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

export default async function SharedNotesPage({
  params,
}: PageProps<"/notes/[token]">) {
  const { token } = await params;
  const lead = await getSharedNotes(token);
  if (!lead) notFound();

  const facts = notesFacts(lead);
  const { doc, files } = sharedNotesDoc(lead);

  return (
    <SharedPage
      kind="person"
      portalHref={`/sales/people/${lead.id}`}
      eyebrow="Lead notes"
      doc={doc}
      files={files}
    >
      <SharedTitle title={facts.title} role={facts.role} />
      <SharedFacts
        items={[
          ...(facts.location
            ? [{ icon: <MapPin className={ICON} />, content: facts.location }]
            : []),
          ...(facts.meeting
            ? [
                {
                  icon: <CalendarClock className={ICON} />,
                  content: (
                    <>
                      Meeting{" "}
                      <span className="font-semibold text-black/85">
                        {facts.meeting.day}
                      </span>
                      , {facts.meeting.time} time
                    </>
                  ),
                },
              ]
            : []),
          ...(facts.meeting?.host
            ? [
                {
                  icon: <UserRound className={ICON} />,
                  content: `Host: ${facts.meeting.host}`,
                },
              ]
            : []),
        ]}
      />
    </SharedPage>
  );
}

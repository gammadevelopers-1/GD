import { getSharedNotes } from "@/data/sales-share";
import { shareCard } from "@/lib/sales/share-card";
import { notesFacts } from "@/lib/sales/share";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/notes/[token]/preview">,
) {
  const { token } = await params;
  const lead = await getSharedNotes(token);
  if (!lead) return new Response(null, { status: 404 });

  const facts = notesFacts(lead);
  return shareCard({
    kind: "person",
    eyebrow: "Lead notes",
    title: facts.title,
    role: facts.role,
    chips: [
      ...(facts.meeting
        ? [{ strong: facts.meeting.day, text: facts.meeting.time }]
        : []),
      ...(facts.location ? [{ text: facts.location }] : []),
    ],
  });
}

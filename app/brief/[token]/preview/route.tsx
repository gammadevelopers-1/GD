import { getSharedBrief } from "@/data/sales-share";
import { shareCard } from "@/lib/sales/share-card";
import { briefFacts } from "@/lib/sales/share";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/brief/[token]/preview">,
) {
  const { token } = await params;
  const brief = await getSharedBrief(token);
  if (!brief) return new Response(null, { status: 404 });

  const facts = briefFacts(brief);
  return shareCard({
    kind: "meeting",
    eyebrow: "Before the meeting",
    title: facts.title,
    role: facts.role,
    chips: [
      { strong: facts.day, text: facts.time },
      ...(facts.host ? [{ text: `Host: ${facts.host}` }] : []),
    ],
  });
}

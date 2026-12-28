import { getRevisionText } from "@/data/contracts";
import { getChatter } from "@/data/team-chat";
import { revisionLabel } from "@/lib/contracts/contract";
import { contractPdf } from "@/lib/contracts/pdf";
import { fileName } from "@/lib/contracts/signing";

export const runtime = "nodejs";

type Props = { params: Promise<{ revisionId: string }> };

export async function GET(_request: Request, { params }: Props) {
  if (!(await getChatter()))
    return new Response("Sign in first.", { status: 401 });
  const text = await getRevisionText((await params).revisionId);
  if (!text) return new Response("Not found.", { status: 404 });
  const label = revisionLabel(text);
  const pdf = await contractPdf({
    title: text.title,
    label,
    project: text.projectName,
    doc: text.doc,
    approval: text.approval,
    toSign: false,
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fileName(text.title, label))}`,
      "Cache-Control": "private, no-store",
    },
  });
}

import { openSignedFile } from "@/lib/contracts/open-file";

export const runtime = "nodejs";

type Props = { params: Promise<{ revisionId: string }> };

export async function GET(_request: Request, { params }: Props) {
  return openSignedFile((await params).revisionId, "evidence");
}

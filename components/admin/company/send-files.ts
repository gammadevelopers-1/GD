import { startCompanyUpload } from "@/app/(admin)/company/actions";
import { toast } from "@/components/ui/sonner";
import type { ChatFile } from "@/lib/chat/messages";
import { pickFile, putFile, type PickedFile } from "@/lib/chat/upload";
import {
  COMPANY_FILE_MAX,
  COMPANY_FILES_AT_ONCE,
  type CompanyFolder,
} from "@/lib/company/files";

export async function pickCompanyFiles(sources: File[], have = 0) {
  const big = sources.filter((file) => file.size > COMPANY_FILE_MAX);
  if (big.length)
    toast.error(
      `${big.map((file) => file.name).join(", ")} ${big.length > 1 ? "are" : "is"} over 50 MB.`,
    );
  let good = sources.filter(
    (file) => file.size > 0 && file.size <= COMPANY_FILE_MAX,
  );
  if (have + good.length > COMPANY_FILES_AT_ONCE) {
    toast.error(`Add up to ${COMPANY_FILES_AT_ONCE} files at a time.`);
    good = good.slice(0, Math.max(0, COMPANY_FILES_AT_ONCE - have));
  }
  return Promise.all(good.map(pickFile));
}

type StartUpload = (file: {
  name: string;
  size: number;
}) => Promise<
  | { ok: true; data: { path: string; url: string } }
  | { ok: false; error: string }
>;

// Files in sent are already uploaded, so trying again does not send them twice.
export async function sendAll(
  startUpload: StartUpload,
  files: PickedFile[],
  sent: Map<string, ChatFile>,
  onPercent: (percent: number) => void,
) {
  const waiting = files.filter((item) => !sent.has(item.key));
  const total = waiting.reduce((sum, item) => sum + item.file.size, 0);
  const progress = new Map<string, number>();
  await Promise.all(
    waiting.map(async (item) => {
      const { file } = item;
      const start = await startUpload({ name: file.name, size: file.size });
      if (!start.ok) throw new Error(start.error);
      await putFile(start.data.url, file, (bytes) => {
        progress.set(item.key, bytes);
        const done = [...progress.values()].reduce(
          (sum, part) => sum + part,
          0,
        );
        onPercent(Math.min(99, Math.round((done / Math.max(1, total)) * 100)));
      });
      sent.set(item.key, {
        path: start.data.path,
        name: file.name,
        type: file.type,
        size: file.size,
        width: item.width,
        height: item.height,
      });
    }),
  );
  return files.map((item) => sent.get(item.key)!);
}

export const sendFiles = (
  folder: CompanyFolder,
  files: PickedFile[],
  sent: Map<string, ChatFile>,
  onPercent: (percent: number) => void,
) =>
  sendAll((file) => startCompanyUpload(folder, file), files, sent, onPercent);

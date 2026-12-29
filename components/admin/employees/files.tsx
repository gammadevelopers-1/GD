"use client";

import { useRef, useState, useTransition } from "react";
import { ExternalLink, FileText, Images, Trash2, Upload } from "lucide-react";
import {
  addEmployeeFile,
  removeEmployeeFile,
  startEmployeeUpload,
} from "@/app/(admin)/employees/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { EmployeeFile } from "@/data/employees";
import { FOCUS_RING, ICON_BUTTON_DANGER, PANEL } from "@/lib/admin-ui";
import { putFile } from "@/lib/chat/upload";
import { formatDateKey } from "@/lib/booking/schedule";
import { uploadProblem } from "@/lib/files/limit";
import { formatMoney } from "@/lib/projects/format";
import type { FileKind } from "@/lib/team/employee";
import { cn } from "@/lib/utils";

const PDF = "application/pdf";
const ANY = `image/png,image/jpeg,image/webp,${PDF}`;
const FILE_MAX = 10 * 1024 * 1024;

const isPicture = (file: EmployeeFile) => file.mimeType?.startsWith("image/");

// The two sides of the CNIC, the agreement with its evidence and any other file.
export function EmployeeFiles({
  profileId,
  files,
}: {
  profileId: string;
  files: EmployeeFile[];
}) {
  const [shown, setShown] = useState<EmployeeFile | null>(null);
  const row = (kind: FileKind, title: string, accept: string) => {
    const found = files.filter((file) => file.kind === kind);
    return (
      <div className="border-t border-black/[0.06] pt-3">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h3 className="text-[13px] font-medium">{title}</h3>
          <AddFile
            profileId={profileId}
            kind={kind}
            accept={accept}
            name={`Add to ${title}`}
          />
        </div>
        {found.length ? (
          <ul className="-mx-2 mt-1 max-h-40 space-y-0.5 overflow-y-auto">
            {found.map((file) => (
              <li key={file.id} className="flex items-center gap-1 pr-2">
                <OpenFile file={file} onOpen={setShown}>
                  {file.fileName}
                </OpenFile>
                <RemoveFile profileId={profileId} file={file} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  };

  return (
    <section className={cn(PANEL, "p-5")}>
      <h2 className="mb-3 flex min-h-8 items-center text-sm font-semibold">
        Files
      </h2>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {(["cnic_front", "cnic_back"] as const).map((kind) => (
            <CnicSide
              key={kind}
              profileId={profileId}
              kind={kind}
              file={files.find((file) => file.kind === kind)}
              onOpen={setShown}
            />
          ))}
        </div>
        {row("agreement", "Signed agreement", PDF)}
        {row("evidence", "Evidence of signing", ANY)}
        {row("other", "Other files", ANY)}
      </div>
      <FilePreview file={shown} onClose={() => setShown(null)} />
    </section>
  );
}

function CnicSide({
  profileId,
  kind,
  file,
  onOpen,
}: {
  profileId: string;
  kind: "cnic_front" | "cnic_back";
  file: EmployeeFile | undefined;
  onOpen: (file: EmployeeFile) => void;
}) {
  const label = kind === "cnic_front" ? "CNIC front" : "CNIC back";
  if (!file)
    return (
      <AddFile
        profileId={profileId}
        kind={kind}
        accept={ANY}
        name={`Upload ${label}`}
        tile={label}
      />
    );
  return (
    <div className="relative">
      <button
        type="button"
        disabled={!file.url}
        aria-label={`Open ${label}`}
        onClick={() => onOpen(file)}
        className={cn(
          "grid h-24 w-full place-items-center overflow-hidden rounded-xl border border-black/[0.09] bg-black/[0.04]",
          FOCUS_RING,
        )}
      >
        {file.url && isPicture(file) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt="" className="size-full object-cover" />
        ) : (
          <FileText className="text-muted-foreground size-5" />
        )}
      </button>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium">{label}</span>
        <RemoveFile profileId={profileId} file={file} />
      </div>
    </div>
  );
}

// The bank screenshot of each month, in a dialog.
export function SalaryFiles({
  profileId,
  files,
  months,
}: {
  profileId: string;
  files: EmployeeFile[];
  months: string[];
}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<EmployeeFile | null>(null);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-10 md:h-8"
      >
        <Images />
        Salary screenshots
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Salary screenshots"
      >
        <ul className="-mx-2 divide-y divide-black/[0.06]">
          {months.map((month) => {
            const file = files.find((item) => item.month === month);
            const label = formatDateKey(`${month}-01`, {
              month: "long",
              year: "numeric",
            });
            return (
              <li
                key={month}
                className="flex min-h-12 items-center gap-1 py-1 pr-2 text-[13px]"
              >
                {file ? (
                  <>
                    <OpenFile file={file} onOpen={setShown}>
                      {label}
                      {file.paid === null ? null : (
                        <span className="text-muted-foreground block text-xs tabular-nums">
                          {formatMoney(file.paid, "PKR")}
                        </span>
                      )}
                    </OpenFile>
                    <RemoveFile profileId={profileId} file={file} />
                  </>
                ) : (
                  <>
                    <span className="text-muted-foreground flex-1 px-2">
                      {label}
                    </span>
                    <AddFile
                      profileId={profileId}
                      kind="salary"
                      month={month}
                      accept={ANY}
                      name={`Upload for ${label}`}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <FilePreview file={shown} onClose={() => setShown(null)} />
      </Modal>
    </>
  );
}

function FilePreview({
  file,
  onClose,
}: {
  file: EmployeeFile | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={file !== null}
      onClose={onClose}
      size="lg"
      title={file?.fileName ?? "File"}
    >
      {file?.url ? (
        <div className="space-y-3">
          {isPicture(file) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={file.url}
              alt={file.fileName}
              className="max-h-[60vh] w-full rounded-xl object-contain"
            />
          ) : (
            <iframe
              src={file.url}
              title={file.fileName}
              className="h-[60vh] w-full rounded-xl border border-black/[0.07]"
            />
          )}
          <a
            href={file.url}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-[13px] font-medium"
          >
            <ExternalLink className="size-3.5" />
            Open in a new tab
          </a>
        </div>
      ) : null}
    </Modal>
  );
}

function OpenFile({
  file,
  onOpen,
  children,
}: {
  file: EmployeeFile;
  onOpen: (file: EmployeeFile) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={!file.url}
      onClick={() => onOpen(file)}
      className={cn(
        "flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium transition-colors duration-150 hover:bg-black/[0.04]",
        FOCUS_RING,
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-black/[0.05]">
        {file.url && isPicture(file) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt="" className="size-full object-cover" />
        ) : (
          <FileText className="text-muted-foreground size-4" />
        )}
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

function AddFile({
  profileId,
  kind,
  accept,
  month,
  name,
  tile,
}: {
  profileId: string;
  kind: FileKind;
  accept: string;
  month?: string;
  name: string;
  // The words on a big empty box, in place of the small button.
  tile?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();

  const add = (file: File) => {
    if (file.size > FILE_MAX) return toast.error("Files can be up to 10MB.");
    const { name, type, size } = file;
    const item = { profileId, kind, month, name, type, size };
    start(async () => {
      try {
        const begun = await startEmployeeUpload(item);
        if (!begun.ok) return void toast.error(begun.error);
        await putFile(begun.data.url, file, () => {});
        const result = await addEmployeeFile({
          ...item,
          path: begun.data.path,
        });
        if (result.status === "success") toast.success(result.message);
        else toast.error(result.message);
      } catch (error) {
        toast.error(uploadProblem(error));
      }
    });
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        aria-label={name}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) add(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        aria-label={name}
        onClick={() => input.current?.click()}
        className={
          tile
            ? "text-muted-foreground h-24 flex-col gap-1.5 rounded-xl border-dashed bg-transparent text-[13px]"
            : "h-10 md:h-8"
        }
      >
        {pending ? <Spinner /> : <Upload />}
        {tile ?? "Upload"}
      </Button>
    </>
  );
}

function RemoveFile({
  profileId,
  file,
}: {
  profileId: string;
  file: EmployeeFile;
}) {
  const [pending, start] = useTransition();
  return (
    <ConfirmAction
      label={
        <>
          <Trash2 className="size-3.5" />
          <span className="sr-only">Remove {file.fileName}</span>
        </>
      }
      confirmLabel="Remove"
      question={`Remove ${file.fileName}?`}
      pending={pending}
      className={cn(ICON_BUTTON_DANGER, "size-10 shrink-0 md:size-7")}
      onConfirm={() =>
        start(async () => {
          const result = await removeEmployeeFile(profileId, file.id);
          if (result.status === "error") toast.error(result.message);
        })
      }
    />
  );
}

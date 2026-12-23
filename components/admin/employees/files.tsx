"use client";

import { useRef, useState, useTransition } from "react";
import { ExternalLink, FileText, Trash2, Upload } from "lucide-react";
import {
  addEmployeeFile,
  removeEmployeeFile,
} from "@/app/(admin)/employees/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { EmployeeFile } from "@/data/employees";
import { FOCUS_RING, ICON_BUTTON_DANGER, PANEL } from "@/lib/admin-ui";
import { formatDateKey } from "@/lib/booking/schedule";
import { formatMoney } from "@/lib/projects/format";
import type { FileKind } from "@/lib/team/employee";
import { cn } from "@/lib/utils";

const PDF = "application/pdf";
const PICTURES = "image/png,image/jpeg,image/webp";
const FILE_MAX = 10 * 1024 * 1024;

export function EmployeeFiles({
  profileId,
  files,
  months,
  salaryDate,
}: {
  profileId: string;
  files: EmployeeFile[];
  months: string[];
  salaryDate: string | null;
}) {
  const [shown, setShown] = useState<EmployeeFile | null>(null);
  const of = (kind: FileKind) => files.filter((file) => file.kind === kind);
  const list = (kind: FileKind, title: string, accept: string) => (
    <Section
      title={title}
      action={
        <AddFile
          profileId={profileId}
          kind={kind}
          accept={accept}
          name={`Add to ${title}`}
        />
      }
    >
      {of(kind).length ? (
        <ul className="space-y-1.5">
          {of(kind).map((file) => (
            <li key={file.id} className="flex items-center gap-1">
              <OpenFile file={file} onOpen={setShown}>
                {file.fileName}
              </OpenFile>
              <RemoveFile profileId={profileId} file={file} />
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );

  return (
    <div className="space-y-5">
      {list("cnic", "CNIC pictures", `${PICTURES},${PDF}`)}
      {list("agreement", "Signed agreement", PDF)}

      <Section
        title="Salary screenshots"
        action={
          salaryDate ? (
            <span className="text-muted-foreground text-[13px]">
              Paid on the {salaryDate}
            </span>
          ) : null
        }
      >
        <ul className="max-h-96 divide-y divide-black/[0.06] overflow-y-auto">
          {months.map((month) => {
            const file = files.find((item) => item.month === month);
            const label = formatDateKey(`${month}-01`, {
              month: "long",
              year: "numeric",
            });
            return (
              <li
                key={month}
                className="flex min-h-12 items-center gap-1 py-1 text-[13px]"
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
                      accept={`${PICTURES},${PDF}`}
                      name={`Upload for ${label}`}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {list("other", "Other files", `${PICTURES},${PDF}`)}

      <Modal
        open={shown !== null}
        onClose={() => setShown(null)}
        size="lg"
        title={shown?.fileName ?? "File"}
      >
        {shown?.url ? (
          <div className="space-y-3">
            {shown.mimeType?.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shown.url}
                alt={shown.fileName}
                className="max-h-[60vh] w-full rounded-xl object-contain"
              />
            ) : (
              <iframe
                src={shown.url}
                title={shown.fileName}
                className="h-[60vh] w-full rounded-xl border border-black/[0.07]"
              />
            )}
            <a
              href={shown.url}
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
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "p-5")}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children ? <div className="-mx-2 mt-2">{children}</div> : null}
    </section>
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
        {file.url && file.mimeType?.startsWith("image/") ? (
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
}: {
  profileId: string;
  kind: FileKind;
  accept: string;
  month?: string;
  name: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();

  const add = (file: File) => {
    if (file.size > FILE_MAX) return toast.error("Files can be up to 10MB.");
    const data = new FormData();
    data.set("profileId", profileId);
    data.set("kind", kind);
    if (month) data.set("month", month);
    data.set("file", file);
    start(async () => {
      const result = await addEmployeeFile(data);
      if (result.status === "success") toast.success(result.message);
      else toast.error(result.message);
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
        className="h-10 md:h-8"
      >
        {pending ? <Spinner /> : <Upload />}
        Upload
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

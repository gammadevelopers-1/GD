"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";

import {
  addSignedContract,
  saveSignedFiles,
  startSignedUpload,
} from "@/app/(admin)/tasks/projects/[id]/contracts/actions";
import { WriteOnly } from "@/components/admin/can-change";
import { FilePick } from "@/components/admin/company/file-pick";
import { sendAll } from "@/components/admin/company/send-files";
import { FormDialog, FormField } from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { ChatFile } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";
import {
  CONTRACT_TITLE_MAX,
  SIGNED_TYPES,
  type Revision,
} from "@/lib/contracts/contract";
import { TOO_BIG, UPLOAD_MAX, uploadProblem } from "@/lib/files/limit";

// Kept exactly as it is. Making a picture smaller would change the evidence.
async function pickSigned([file]: File[]): Promise<PickedFile[]> {
  if (!file) return [];
  if (!SIGNED_TYPES.includes(file.type)) {
    toast.error("Use a PDF or a picture.");
    return [];
  }
  if (file.size > UPLOAD_MAX) {
    toast.error(TOO_BIG);
    return [];
  }
  return [
    { key: crypto.randomUUID(), file, url: "", width: null, height: null },
  ];
}

// The signed copy and the evidence of one version.
export function SignedFiles({
  projectId,
  revision,
  main = false,
}: {
  projectId: string;
  revision: Pick<Revision, "id" | "hasSignedFile" | "hasEvidence">;
  main?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { hasSignedFile, hasEvidence } = revision;
  const label = !hasSignedFile
    ? "Upload signed copy"
    : hasEvidence
      ? "Change files"
      : "Add evidence";
  return (
    <WriteOnly>
      <Button
        type="button"
        variant={main ? "admin-cta" : "outline"}
        size={main ? "admin-lg" : "default"}
        className={main ? undefined : "h-10 md:h-8"}
        onClick={() => setOpen(true)}
      >
        <Upload className={main ? "size-4" : undefined} />
        {label}
      </Button>
      <FormDialog open={open} onClose={() => setOpen(false)} title={label}>
        <SignedForm
          projectId={projectId}
          has={{ signed: hasSignedFile, evidence: hasEvidence }}
          save={(_, files) => saveSignedFiles(revision.id, files)}
          onClose={() => setOpen(false)}
        />
      </FormDialog>
    </WriteOnly>
  );
}

// A contract that was written and signed outside the app.
export function AddSignedContract({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <WriteOnly>
      <Button
        type="button"
        variant="outline"
        className="h-10 md:h-8"
        onClick={() => setOpen(true)}
      >
        <Upload />
        Upload signed contract
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Upload signed contract"
      >
        <SignedForm
          projectId={projectId}
          named
          save={(title, files) => addSignedContract(projectId, title, files)}
          onClose={() => setOpen(false)}
        />
      </FormDialog>
    </WriteOnly>
  );
}

function SignedForm({
  projectId,
  named = false,
  has = { signed: false, evidence: false },
  save,
  onClose,
}: {
  projectId: string;
  named?: boolean;
  has?: { signed: boolean; evidence: boolean };
  save: (
    title: string,
    files: { signed: string | null; evidence: string | null },
  ) => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [signed, setSigned] = useState<PickedFile | null>(null);
  const [evidence, setEvidence] = useState<PickedFile | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  // Trying again does not upload the same file twice.
  const sent = useRef(new Map<string, ChatFile>());

  const ready =
    (signed || (has.signed && evidence)) && (!named || title.trim());
  const accept = SIGNED_TYPES.join(",");

  const submit = () =>
    start(async () => {
      setProblem("");
      try {
        const picked = [signed, evidence].filter((file) => file !== null);
        const types = new Map(
          picked.map((item) => [item.file.name, item.file.type]),
        );
        await sendAll(
          (file) =>
            startSignedUpload(projectId, {
              ...file,
              type: types.get(file.name) ?? "",
            }),
          picked,
          sent.current,
          () => {},
        );
        const pathOf = (file: PickedFile | null) =>
          file ? (sent.current.get(file.key)?.path ?? null) : null;
        const saved = await save(title, {
          signed: pathOf(signed),
          evidence: pathOf(evidence),
        });
        if (!saved.ok) return setProblem(saved.error);
        toast.success("Saved");
        onClose();
        router.refresh();
      } catch (error) {
        setProblem(uploadProblem(error));
      }
    });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !saving) submit();
      }}
    >
      {named ? (
        <FormField label="Name" htmlFor="signed-name">
          <Input
            id="signed-name"
            autoFocus
            autoComplete="off"
            maxLength={CONTRACT_TITLE_MAX}
            placeholder="Website contract"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-10 md:h-8"
          />
        </FormField>
      ) : null}
      <FormField label="Signed contract">
        <FilePick
          label={has.signed ? "Pick another file" : "Pick a PDF or picture"}
          accept={accept}
          file={signed}
          onFile={setSigned}
          pick={pickSigned}
        />
      </FormField>
      <FormField label="Evidence, like the signing certificate">
        <FilePick
          label={has.evidence ? "Pick another file" : "Pick a PDF or picture"}
          accept={accept}
          file={evidence}
          onFile={setEvidence}
          pick={pickSigned}
        />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !ready}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Eye, Paperclip, X } from "lucide-react";

import {
  readPortfolioLogin,
  savePortfolio,
} from "@/app/(admin)/portfolio/actions";
import { FileIcon, PlayMark } from "@/components/admin/chat/chat-files";
import {
  pickCompanyFiles,
  sendFiles,
} from "@/components/admin/company/send-files";
import { FormField } from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { AddLink, LinkRows, useLinks } from "@/components/admin/work/link-box";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING } from "@/lib/admin-ui";
import { fileKind, type ChatFile } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";
import {
  companyFileUrl,
  type DemoLogin,
  type PortfolioItem,
} from "@/lib/company/files";
import { uploadProblem } from "@/lib/files/limit";
import { cn } from "@/lib/utils";

const CONTROL = "h-10 md:h-8";

export function PortfolioForm({
  item,
  onDone,
}: {
  item: PortfolioItem | null;
  onDone: () => void;
}) {
  const [values, setValues] = useState({
    name: item?.name ?? "",
    liveUrl: item?.liveUrl ?? "",
    repoUrl: item?.repoUrl ?? "",
    notes: item?.notes ?? "",
  });
  const [links, setLinks] = useState({
    links: item?.links ?? "",
    linkTitles: item?.linkTitles ?? {},
  });
  // null: there is a saved login and nobody has opened it here.
  const [login, setLogin] = useState<DemoLogin | null>(
    item?.hasLogin ? null : { email: "", password: "", more: "" },
  );
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<PickedFile[]>([]);
  const [problem, setProblem] = useState("");
  const [percent, setPercent] = useState(0);
  const [saving, start] = useTransition();
  const [opening, startOpening] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const sent = useRef(new Map<string, ChatFile>());
  const urls = useRef<string[]>([]);
  const kept = (item?.files ?? []).filter((file) => !removed.includes(file.id));
  const box = useLinks({
    ...links,
    videoUrl: "",
    onLinks: (next) => setLinks((now) => ({ ...now, ...next })),
    hasVideo: false,
  });

  useEffect(() => {
    const list = urls.current;
    return () => list.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const field = (name: keyof typeof values) => ({
    id: `portfolio-${name}`,
    value: values[name],
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      setProblem("");
      setValues({ ...values, [name]: event.target.value });
    },
  });

  async function add(files: File[]) {
    const picked = await pickCompanyFiles(files, added.length);
    urls.current.push(...picked.map((file) => file.url));
    setAdded((list) => [...list, ...picked]);
  }

  const openLogin = () =>
    startOpening(async () => {
      const result = await readPortfolioLogin(item!.id).catch(() => null);
      if (result?.ok) setLogin(result.data.login);
      else toast.error(result?.error ?? "The login did not open. Try again.");
    });

  const save = () =>
    start(async () => {
      if (!values.name.trim()) return setProblem("Give the project a name.");
      try {
        const addFiles = await sendFiles(
          "portfolio",
          added,
          sent.current,
          setPercent,
        );
        const result = await savePortfolio(item?.id ?? null, {
          ...values,
          ...links,
          login,
          removeFiles: removed,
          addFiles,
        });
        if (!result.ok) return setProblem(result.error);
        toast.success("Project saved");
        onDone();
      } catch (error) {
        setProblem(uploadProblem(error));
      }
    });

  const loginField = (name: "email" | "password", label: string) => (
    <FormField label={label} htmlFor={`portfolio-${name}`}>
      {login ? (
        <Input
          id={`portfolio-${name}`}
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          value={login[name]}
          onChange={(event) =>
            setLogin({ ...login, [name]: event.target.value })
          }
          className={CONTROL}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={opening}
          onClick={openLogin}
          className={cn(CONTROL, "justify-start")}
        >
          {opening ? <Spinner /> : <Eye />}
          Show the saved one
        </Button>
      )}
    </FormField>
  );

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
      onPaste={(event) => {
        const files = [...event.clipboardData.files];
        if (!files.length) return;
        event.preventDefault();
        void add(files);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        void add([...event.dataTransfer.files]);
      }}
    >
      <FormField label="Project name" htmlFor="portfolio-name">
        <Input
          {...field("name")}
          autoFocus
          autoComplete="off"
          maxLength={120}
          className={CONTROL}
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Live link" htmlFor="portfolio-liveUrl">
          <Input
            {...field("liveUrl")}
            type="url"
            autoComplete="off"
            maxLength={2000}
            className={CONTROL}
          />
        </FormField>
        <FormField label="GitHub link" htmlFor="portfolio-repoUrl">
          <Input
            {...field("repoUrl")}
            type="url"
            autoComplete="off"
            maxLength={2000}
            className={CONTROL}
          />
        </FormField>
        {loginField("email", "Demo email")}
        {loginField("password", "Demo password")}
      </div>
      {login?.more ? (
        <FormField label="More logins" htmlFor="portfolio-more">
          <Textarea
            id="portfolio-more"
            value={login.more}
            maxLength={4000}
            rows={2}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) =>
              setLogin({ ...login, more: event.target.value })
            }
            className="font-mono"
          />
        </FormField>
      ) : null}
      <FormField label="Notes" htmlFor="portfolio-notes">
        <Textarea {...field("notes")} maxLength={10000} rows={3} />
      </FormField>
      <FormField label="Resources">
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {kept.map((file) => (
            <Tile
              key={file.id}
              file={file}
              onRemove={() => setRemoved([...removed, file.id])}
            />
          ))}
          {added.map((file) => (
            <Tile
              key={file.key}
              file={{
                path: file.url,
                name: file.file.name,
                type: file.file.type,
                size: file.file.size,
                width: file.width,
                height: file.height,
              }}
              onRemove={() =>
                setAdded(added.filter((other) => other.key !== file.key))
              }
            />
          ))}
          <li>
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className={cn(
                "text-muted-foreground hover:bg-muted flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-black/20 text-xs transition-colors",
                FOCUS_RING,
              )}
            >
              <Paperclip className="size-4" />
              Add files
            </button>
          </li>
        </ul>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Files"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length) void add(files);
          }}
        />
        {box.items.length ? <LinkRows box={box} canChange /> : null}
        <AddLink box={box} />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {saving && percent && added.length ? `Saving ${percent}%` : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// The picture, the first moment of the video, or the icon of the file.
export function FilePreview({
  file,
  className,
}: {
  file: ChatFile;
  className?: string;
}) {
  const look = cn("size-full object-cover", className);
  const kind = fileKind(file);
  if (kind === "video")
    return (
      <>
        <video
          muted
          playsInline
          preload="metadata"
          src={`${companyFileUrl(file)}#t=0.1`}
          aria-label={file.name}
          className={look}
        />
        <PlayMark className="size-6" />
      </>
    );
  if (kind !== "image")
    return (
      <span className="text-muted-foreground flex size-full flex-col items-center justify-center gap-1.5 px-2">
        <FileIcon file={file} className="size-5" />
        <span className="w-full truncate text-center text-xs">{file.name}</span>
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={companyFileUrl(file)}
      alt={file.name}
      loading="lazy"
      draggable={false}
      className={look}
    />
  );
}

function Tile({ file, onRemove }: { file: ChatFile; onRemove: () => void }) {
  return (
    <li className="bg-muted relative aspect-[4/3] overflow-hidden rounded-xl">
      <FilePreview file={file} />
      <Button
        type="button"
        variant="secondary"
        size="icon-xs"
        aria-label={`Remove ${file.name}`}
        onClick={onRemove}
        className="absolute top-1 right-1 bg-white/90 shadow-sm hover:bg-white max-md:size-8"
      >
        <X />
      </Button>
    </li>
  );
}

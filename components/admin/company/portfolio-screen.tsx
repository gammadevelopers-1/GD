"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  Images,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import {
  deletePortfolio,
  readPortfolioLogin,
  savePortfolio,
} from "@/app/(admin)/portfolio/actions";
import { WriteOnly } from "@/components/admin/can-change";
import {
  ImageViewer,
  PlayMark,
  type OpenImages,
} from "@/components/admin/chat/chat-files";
import {
  pickCompanyFiles,
  sendFiles,
} from "@/components/admin/company/send-files";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { fileKind, opensLarge, type ChatFile } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";
import { companyFileUrl, type PortfolioItem } from "@/lib/company/files";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

export function PortfolioScreen({ items }: { items: PortfolioItem[] }) {
  const words = useQuery().trim().toLowerCase();
  // The search opens a project with ?open=. A click here does not change the
  // address: doing that during a save makes the page keep the old list.
  const linked = useSearchParams().get("open");
  const [seenLink, setSeenLink] = useState(linked);
  const [openId, setOpenId] = useState(linked);
  const [editing, setEditing] = useState<PortfolioItem | "new" | null>(null);
  if (seenLink !== linked) {
    setSeenLink(linked);
    if (linked) setOpenId(linked);
  }
  const open = items.find((item) => item.id === openId) ?? null;
  const shown = items.filter((item) =>
    `${item.name} ${item.notes}`.toLowerCase().includes(words),
  );

  return (
    <>
      <PageHeading
        title="Portfolio"
        action={
          <WriteOnly>
            <Button
              type="button"
              variant="admin-cta"
              size="admin-lg"
              onClick={() => setEditing("new")}
            >
              <Plus className="size-4" />
              Add project
            </Button>
          </WriteOnly>
        }
      />
      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((item) => (
            <Card key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
          ))}
        </ul>
      ) : words ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing matches.
        </p>
      ) : (
        <EmptyState
          icon={Images}
          title="No projects yet"
          description="Add one with its links, demo login and screenshots."
        />
      )}

      <FormDialog
        open={Boolean(open) && editing === null}
        onClose={() => {
          setOpenId(null);
          if (linked) window.history.replaceState(null, "", "/portfolio");
        }}
        title={open?.name ?? ""}
        wide
      >
        {open ? (
          <Details
            key={open.id}
            item={open}
            onEdit={() => setEditing(open)}
            onDeleted={() => setOpenId(null)}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Add project" : "Edit project"}
        wide
      >
        {editing ? (
          <ProjectForm
            item={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

function Shot({ file, className }: { file: ChatFile; className?: string }) {
  if (fileKind(file) === "video")
    return (
      <>
        <video
          muted
          playsInline
          preload="metadata"
          src={`${companyFileUrl(file)}#t=0.1`}
          aria-label={file.name}
          className={cn("size-full object-cover", className)}
        />
        <PlayMark className="size-10" />
      </>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={companyFileUrl(file)}
      alt={file.name}
      loading="lazy"
      draggable={false}
      className={cn("size-full object-cover", className)}
    />
  );
}

function Card({ item, onOpen }: { item: PortfolioItem; onOpen: () => void }) {
  const cover = item.shots[0];
  return (
    <li
      className={cn(
        PANEL,
        "group relative overflow-hidden bg-white hover:border-black/20",
      )}
    >
      <div className="bg-muted relative aspect-[16/10] overflow-hidden">
        {cover ? (
          <Shot file={cover} className="object-top" />
        ) : (
          <span className="font-display text-muted-foreground grid size-full place-items-center text-4xl font-semibold">
            {item.name.slice(0, 1).toUpperCase()}
          </span>
        )}
      </div>
      <div className="flex h-14 items-center gap-1 px-4 md:h-13">
        <button
          type="button"
          onClick={onOpen}
          className="focus-visible:after:ring-ring/50 min-w-0 flex-1 truncate text-left text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-2"
        >
          {item.name}
        </button>
        {item.liveUrl ? (
          <IconLink href={item.liveUrl} label={`Open ${item.name}`}>
            <Globe />
          </IconLink>
        ) : null}
        {item.repoUrl ? (
          <IconLink href={item.repoUrl} label={`Open the ${item.name} repo`}>
            <Code2 />
          </IconLink>
        ) : null}
      </div>
    </li>
  );
}

function IconLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      asChild
      variant="outline"
      size="icon"
      className="text-muted-foreground relative z-1 -my-1 size-10 md:size-8"
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
      >
        {children}
      </a>
    </Button>
  );
}

function Details({
  item,
  onEdit,
  onDeleted,
}: {
  item: PortfolioItem;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const [viewing, setViewing] = useState<OpenImages | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const large = item.shots.filter(opensLarge);

  const remove = () =>
    start(async () => {
      const result = await deletePortfolio(item.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "The project was not deleted. Try again.");
        return;
      }
      toast.success(`${item.name} deleted`);
      setAsking(false);
      onDeleted();
    });

  return (
    <div className="grid gap-5">
      {item.shots.length ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {item.shots.map((shot) => (
            <li
              key={shot.id}
              className="bg-muted relative aspect-[16/10] overflow-hidden rounded-xl"
            >
              <button
                type="button"
                aria-label={`Open ${shot.name}`}
                className={cn("absolute inset-0 rounded-xl", FOCUS_RING)}
                onClick={() =>
                  setViewing({ files: large, index: large.indexOf(shot) })
                }
              >
                <Shot file={shot} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="grid gap-4 text-sm">
        {item.liveUrl ? (
          <Line label="Live link">
            <Outside href={item.liveUrl} />
          </Line>
        ) : null}
        {item.repoUrl ? (
          <Line label="Repo link">
            <Outside href={item.repoUrl} />
          </Line>
        ) : null}
        {item.hasLogin ? (
          <Line label="Demo login">
            <Login id={item.id} />
          </Line>
        ) : null}
        {item.notes ? (
          <Line label="Notes">
            <p className="leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap">
              {item.notes
                .split(/(https?:\/\/[^\s]+)/g)
                .map((part, index) =>
                  index % 2 ? <Outside key={index} href={part} /> : part,
                )}
            </p>
          </Line>
        ) : null}
      </dl>
      <WriteOnly>
        <DialogFooter>
          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={() => setAsking(true)}
          >
            <Trash2 />
            Delete
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={onEdit}>
            <Pencil />
            Edit
          </Button>
        </DialogFooter>
      </WriteOnly>
      <ImageViewer open={viewing} onChange={setViewing} link={companyFileUrl} />
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${item.name}?`}
        note="Its screenshots, notes and demo login are deleted for good."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </div>
  );
}

function Line({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground mb-1 text-xs">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Outside({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-gd-green-ink [overflow-wrap:anywhere] hover:underline"
    >
      {href.replace(/^https?:\/\//, "").replace(/\/$/, "")}
    </a>
  );
}

function Login({ id }: { id: string }) {
  const [login, setLogin] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();

  async function load() {
    if (login !== null) return login;
    const result = await readPortfolioLogin(id).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.error ?? "The login did not open. Try again.");
      return null;
    }
    setLogin(result.data.login);
    return result.data.login;
  }

  const show = () =>
    start(async () => {
      if (shown) setShown(false);
      else if ((await load()) !== null) setShown(true);
    });
  const copy = () =>
    start(async () => {
      const text = await load();
      if (text === null) return;
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      } catch {
        toast.error("Copy was blocked by the browser.");
      }
    });

  return (
    <div className="bg-muted flex items-start gap-1.5 rounded-xl py-1.5 pr-1.5 pl-3">
      <pre className="min-w-0 flex-1 self-center font-mono text-[13px] break-all whitespace-pre-wrap">
        {shown && login !== null ? login : "••••••••••••"}
      </pre>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={shown ? "Hide the login" : "Show the login"}
        disabled={busy}
        onClick={show}
        className="size-10 md:size-8"
      >
        {shown ? <EyeOff /> : <Eye />}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Copy the login"
        disabled={busy}
        onClick={copy}
        className="size-10 md:size-8"
      >
        {copied ? <Check className="text-gd-green-ink" /> : <Copy />}
      </Button>
    </div>
  );
}

function ProjectForm({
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
  // null: there is a saved login and nobody has opened it here.
  const [login, setLogin] = useState<string | null>(item?.hasLogin ? null : "");
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<PickedFile[]>([]);
  const [problem, setProblem] = useState("");
  const [percent, setPercent] = useState(0);
  const [saving, start] = useTransition();
  const [opening, startOpening] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const sent = useRef(new Map<string, ChatFile>());
  const urls = useRef<string[]>([]);
  const kept = (item?.shots ?? []).filter((shot) => !removed.includes(shot.id));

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
    const media = files.filter((file) =>
      ["image", "video"].includes(fileKind(file)),
    );
    if (media.length < files.length)
      toast.error("Only pictures and videos can go here.");
    const picked = await pickCompanyFiles(media, added.length);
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
        const addShots = await sendFiles(
          "portfolio",
          added,
          sent.current,
          setPercent,
        );
        const result = await savePortfolio(item?.id ?? null, {
          ...values,
          login,
          removeShots: removed,
          addShots,
        });
        if (!result.ok) return setProblem(result.error);
        toast.success("Project saved");
        onDone();
      } catch (error) {
        setProblem(
          error instanceof Error && /upload|50 MB|empty/.test(error.message)
            ? error.message
            : "The project was not saved. Try again.",
        );
      }
    });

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
          className="h-9 md:h-8"
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Live link" htmlFor="portfolio-liveUrl">
          <Input
            {...field("liveUrl")}
            type="url"
            autoComplete="off"
            maxLength={2000}
            className="h-9 md:h-8"
          />
        </FormField>
        <FormField label="Repo link" htmlFor="portfolio-repoUrl">
          <Input
            {...field("repoUrl")}
            type="url"
            autoComplete="off"
            maxLength={2000}
            className="h-9 md:h-8"
          />
        </FormField>
      </div>
      <FormField
        label="Demo login"
        htmlFor={login === null ? undefined : "portfolio-login"}
      >
        {login === null ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="justify-start"
            disabled={opening}
            onClick={openLogin}
          >
            {opening ? <Spinner /> : <Eye />}
            Show the saved login
          </Button>
        ) : (
          <Textarea
            id="portfolio-login"
            value={login}
            maxLength={5000}
            rows={2}
            spellCheck={false}
            autoComplete="off"
            placeholder={"Email\nPassword"}
            onChange={(event) => setLogin(event.target.value)}
            className="font-mono"
          />
        )}
      </FormField>
      <FormField label="Notes" htmlFor="portfolio-notes">
        <Textarea {...field("notes")} maxLength={10000} rows={3} />
      </FormField>
      <FormField label="Screenshots">
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {kept.map((shot) => (
            <Tile
              key={shot.id}
              file={shot}
              onRemove={() => setRemoved([...removed, shot.id])}
            />
          ))}
          {added.map((shot) => (
            <Tile
              key={shot.key}
              file={{
                path: shot.url,
                name: shot.file.name,
                type: shot.file.type,
                size: shot.file.size,
                width: shot.width,
                height: shot.height,
              }}
              onRemove={() =>
                setAdded(added.filter((other) => other.key !== shot.key))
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
              <ImagePlus className="size-4" />
              Add or paste
            </button>
          </li>
        </ul>
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          aria-label="Screenshots"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length) void add(files);
          }}
        />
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

function Tile({ file, onRemove }: { file: ChatFile; onRemove: () => void }) {
  return (
    <li className="bg-muted relative aspect-[4/3] overflow-hidden rounded-xl">
      <Shot file={file} />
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

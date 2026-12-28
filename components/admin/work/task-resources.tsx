"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  ImagePlus,
  Link2,
  Lock,
  Palette,
  Pencil,
  Plus,
  Presentation,
  Search,
  Sheet,
  Type,
  Upload,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  addWorkFiles,
  removeWorkFile,
  startWorkFileUpload,
} from "@/app/(admin)/tasks/actions";
import {
  FileIcon,
  ImageViewer,
  type OpenImages,
} from "@/components/admin/chat/chat-files";
import { useCanChange } from "@/components/admin/can-change";
import { TagChip } from "@/components/admin/company/tags";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { Face } from "@/components/admin/work/face";
import { KeyList } from "@/components/admin/work/project-keys";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  fileKind,
  fileSize,
  opensLarge,
  type ChatFile,
} from "@/lib/chat/messages";
import { pickFile, putFile, type PickedFile } from "@/lib/chat/upload";
import { RAISED } from "@/lib/admin-ui";
import { tooBigText, UPLOAD_MAX, UPLOAD_MAX_TEXT } from "@/lib/files/limit";
import { cn } from "@/lib/utils";
import {
  WORK_FILES_AT_ONCE,
  RESOURCE_KIND_LABEL,
  RESOURCE_KINDS,
  describeLink,
  isKind,
  opensInBrowser,
  resourceUrl,
  withNewLinks,
  type LinkChange,
  type LinkKind,
  type NewLink,
  type ResourceHome,
  type ResourceKind,
  type TaskFile,
  type TaskKey,
} from "@/lib/work/resources";
import { linkList, safeHref } from "@/lib/work/tasks";

type Upload = PickedFile & { sent: number };

type LinkItem = { value: string; video: boolean; title: string };

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

const stampFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const LINK_ICON: Record<LinkKind, typeof Link2> = {
  video: Video,
  doc: FileText,
  sheet: Sheet,
  slides: Presentation,
  design: Palette,
  code: Code2,
  link: Link2,
};

const HOVER_TOOL =
  "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";

const hasFiles = (event: React.DragEvent) =>
  event.dataTransfer.types.includes("Files");

function isEditable(target: Element) {
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable=''], [contenteditable='true']",
    ),
  );
}

// A screenshot pasted from the clipboard is called image.png; give it a date.
function nameScreenshot(file: File) {
  if (!/^image\.\w+$/i.test(file.name)) return file;
  const ext = file.name.split(".").pop() ?? "png";
  const stamp = stampFormat
    .format(new Date())
    .replace(/[,:]/g, (c) => (c === ":" ? "." : ""));
  return new File([file], `Screenshot ${stamp}.${ext}`, { type: file.type });
}

// Each line is a link; a line with links and words keeps just the links.
function linksIn(text: string) {
  return linkList(text).flatMap(
    (line) => line.match(/https?:\/\/\S+/gi) ?? [line],
  );
}

const NO_FILES: TaskFile[] = [];

export function TaskResources({
  home,
  title = "Resources",
  me,
  onTask,
  files: initialFiles,
  chatFiles = NO_FILES,
  keys,
  videoUrl,
  links,
  linkTitles,
  onLinks,
  find,
  className,
}: {
  home: ResourceHome;
  // null in the project dialog, which has its own title.
  title?: string | null;
  me: string;
  onTask: boolean;
  files: TaskFile[];
  // Sent in the chat, shown here too.
  chatFiles?: TaskFile[];
  // null: this person is not on the task, so the keys stay hidden. Left out: no keys here.
  keys?: TaskKey[] | null;
  videoUrl: string;
  links: string;
  linkTitles: Record<string, string>;
  onLinks: (next: LinkChange) => void;
  // Set when the top bar does the searching, so there is no box here.
  find?: string;
  className?: string;
}) {
  const [files, setFiles] = useState(initialFiles);
  const [seenFiles, setSeenFiles] = useState(initialFiles);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [viewing, setViewing] = useState<OpenImages | null>(null);
  const [removing, setRemoving] = useState<TaskFile | null>(null);
  const [removingNow, setRemovingNow] = useState(false);
  const [addingKey, setAddingKey] = useState(false);
  const [picker, setPicker] = useState<HTMLInputElement | null>(null);
  const [newLink, setNewLink] = useState<NewLink>({ url: "", title: "" });
  // View-only people can open everything here but add or remove nothing.
  const canChange = useCanChange();
  const [askTitle, setAskTitle] = useState(0);
  const [typed, setSearch] = useState("");
  const [picked, setPicked] = useState<ResourceKind | null>(null);
  const search = find ?? typed;
  const section = useRef<HTMLElement>(null);

  if (seenFiles !== initialFiles) {
    setSeenFiles(initialFiles);
    setFiles(initialFiles);
  }

  const words = search.trim().toLowerCase();
  const matches = (...texts: (string | null | undefined)[]) =>
    texts.some((text) => text?.toLowerCase().includes(words));
  const allFiles = [...files, ...chatFiles];
  const linkCount = linkList(links).length + (videoUrl.trim() ? 1 : 0);
  const countOf = (kind: ResourceKind) =>
    kind === "link"
      ? linkCount
      : kind === "key"
        ? (keys?.length ?? 0)
        : allFiles.filter((file) => isKind(file, kind)).length;
  const kinds = RESOURCE_KINDS.filter(countOf);
  const kind = picked && kinds.includes(picked) ? picked : null;
  const showsFiles = kind !== "link" && kind !== "key";
  const showsLinks = !kind || kind === "link";
  const showsKeys = keys !== undefined && (!kind || kind === "key");
  const shownFiles = allFiles.filter(
    (file) =>
      showsFiles &&
      (!kind || isKind(file, kind)) &&
      matches(file.name, file.addedByName),
  );
  const photos = shownFiles.filter((file) => fileKind(file) === "image");
  const view = (file: TaskFile) => {
    const large = shownFiles.filter(opensLarge);
    setViewing({ files: large, index: large.indexOf(file) });
  };
  const others = shownFiles.filter((file) => fileKind(file) !== "image");
  const photoUploads = uploads.filter(
    (item) => fileKind(item.file) === "image",
  );
  const otherUploads = uploads.filter(
    (item) => fileKind(item.file) !== "image",
  );
  const empty = !allFiles.length && !uploads.length;

  async function upload(sources: File[]) {
    const tooBig = sources.filter((file) => file.size > UPLOAD_MAX);
    if (tooBig.length) toast.error(tooBigText(tooBig.map((file) => file.name)));
    let chosen = sources.filter(
      (file) => file.size > 0 && file.size <= UPLOAD_MAX,
    );
    if (chosen.length > WORK_FILES_AT_ONCE) {
      toast.error(`Add up to ${WORK_FILES_AT_ONCE} files at a time.`);
      chosen = chosen.slice(0, WORK_FILES_AT_ONCE);
    }
    if (!chosen.length) return;

    const picked = await Promise.all(chosen.map((file) => pickFile(file)));
    setUploads((list) => [
      ...list,
      ...picked.map((item) => ({ ...item, sent: 0 })),
    ]);
    const finish = (key: string) => {
      setUploads((list) => list.filter((item) => item.key !== key));
    };

    const done: ChatFile[] = [];
    await Promise.all(
      picked.map(async (item) => {
        const start = await startWorkFileUpload(home, {
          name: item.file.name,
          size: item.file.size,
        }).catch(() => null);
        if (!start?.ok) {
          toast.error(
            start?.error ?? `${item.file.name} did not upload. Try again.`,
          );
          finish(item.key);
          return;
        }
        try {
          await putFile(start.data.url, item.file, (sent) =>
            setUploads((list) =>
              list.map((entry) =>
                entry.key === item.key ? { ...entry, sent } : entry,
              ),
            ),
          );
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : `${item.file.name} did not upload.`,
          );
          finish(item.key);
          return;
        }
        done.push({
          path: start.data.path,
          name: item.file.name,
          type: item.file.type,
          size: item.file.size,
          width: item.width,
          height: item.height,
        });
      }),
    );

    if (done.length) {
      const result = await addWorkFiles(home, done).catch(() => null);
      if (!result?.ok)
        toast.error(result?.error ?? "The files were not added. Try again.");
      else {
        setFiles(result.data.files);
        toast.success(
          done.length === 1
            ? `${done[0].name} added`
            : `${done.length} files added`,
        );
      }
    }
    setUploads((list) =>
      list.filter((item) => !picked.some((p) => p.key === item.key)),
    );
    for (const item of picked) URL.revokeObjectURL(item.url);
  }

  const items: LinkItem[] = [
    ...(videoUrl.trim() ? [{ value: videoUrl.trim(), video: true }] : []),
    ...linkList(links).map((value) => ({ value, video: false })),
  ].map((item) => ({ ...item, title: linkTitles[item.value] ?? "" }));

  const shownLinks = items.filter((item) =>
    matches(item.title, item.value, describeLink(item.value).label),
  );
  const shownKeys = keys?.filter((key) => matches(key.key)) ?? null;
  const total = allFiles.length + items.length + (keys?.length ?? 0);
  const found =
    shownFiles.length +
    (showsLinks ? shownLinks.length : 0) +
    (showsKeys ? (shownKeys?.length ?? 0) : 0);

  // The first video link becomes the task's video; the rest go in the links.
  function addLinks(entries: NewLink[]) {
    const next = withNewLinks(
      { videoUrl, links, linkTitles },
      entries,
      home.kind === "task",
    );
    if (!next) return false;
    onLinks(next);
    return true;
  }

  function removeLink(item: LinkItem) {
    const titles = { ...linkTitles };
    delete titles[item.value];
    onLinks(
      item.video
        ? { videoUrl: "", linkTitles: titles }
        : {
            links: linkList(links)
              .filter((value) => value !== item.value)
              .join("\n"),
            linkTitles: titles,
          },
    );
  }

  function renameLink(item: LinkItem, title: string) {
    const words = title.replace(/\s+/g, " ").trim().slice(0, 120);
    if (words === item.title) return;
    const titles = { ...linkTitles };
    if (words) titles[item.value] = words;
    else delete titles[item.value];
    onLinks({ linkTitles: titles });
  }

  // One link waits in the box for its title; several are added at once.
  function takeLinks(text: string) {
    const found = [...new Set(linksIn(text))].filter((item) => safeHref(item));
    if (!found.length) return 0;
    if (found.length === 1) {
      if (items.some((item) => item.value === found[0])) {
        toast("That link is already here");
        return 1;
      }
      // A link already waiting in the box is added first, with its title.
      const waiting = newLink.url.trim();
      if (waiting && safeHref(waiting) && waiting !== found[0])
        addLinks([{ url: waiting, title: newLink.title }]);
      setNewLink({ url: found[0], title: "" });
      setAskTitle((count) => count + 1);
      return 1;
    }
    if (addLinks(found.map((url) => ({ url, title: "" }))))
      toast.success(`${found.length} links added`);
    return found.length;
  }

  // Paste anywhere on the task: files and screenshots land here; a link pasted
  // outside a text box is added to the links. The chat keeps its own pastes.
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (!canChange || event.defaultPrevented || !event.clipboardData) return;
    const target = event.target instanceof Element ? event.target : null;
    const box = target?.closest(
      "[data-chat-room], [role='dialog'], [role='alertdialog']",
    );
    if (box && !box.contains(section.current)) return;
    const pasted = [...event.clipboardData.files];
    if (pasted.length) {
      event.preventDefault();
      void upload(pasted.map(nameScreenshot));
      return;
    }
    if (target && isEditable(target)) return;
    if (takeLinks(event.clipboardData.getData("text"))) event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, []);

  function confirmRemove() {
    if (!removing) return;
    setRemovingNow(true);
    removeWorkFile(home, removing.id)
      .then((result) => {
        setRemovingNow(false);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setFiles(result.data.files);
        setRemoving(null);
      })
      .catch(() => {
        setRemovingNow(false);
        toast.error("The file was not removed. Try again.");
      });
  }

  const canRemove = (file: TaskFile) =>
    canChange && !file.fromChat && (onTask || file.addedBy === me);

  return (
    <section
      ref={section}
      aria-label="Resources"
      className={cn(RAISED, "bg-muted relative flex flex-col", className)}
      onDragOver={(event) => {
        if (!canChange || !hasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        if (!canChange || !hasFiles(event)) return;
        event.preventDefault();
        setDragging(false);
        void upload([...event.dataTransfer.files]);
      }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-black/[0.07] px-4 py-2.5 sm:px-5">
        {title ? (
          <h2 className="mr-auto text-base font-semibold">{title}</h2>
        ) : null}
        {total && find === undefined ? (
          <InputGroup className="h-9 bg-white max-sm:order-last max-sm:w-full sm:w-56 md:h-8">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search resources"
              placeholder={
                keys ? "Search files, links, keys" : "Search files and links"
              }
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearch("");
              }}
            />
          </InputGroup>
        ) : null}
        {canChange ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="bg-white"
            onClick={() => picker?.click()}
          >
            <Upload />
            Upload
          </Button>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 px-4 py-4 sm:px-5 lg:overflow-y-auto lg:overscroll-contain">
        <input
          ref={setPicker}
          type="file"
          multiple
          hidden
          aria-hidden
          tabIndex={-1}
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            event.target.value = "";
            if (chosen.length) void upload(chosen);
          }}
        />

        {kinds.length > 1 ? (
          <div
            role="group"
            aria-label="Filter resources"
            className="mb-4 flex flex-wrap gap-1.5"
          >
            <TagChip on={!kind} onClick={() => setPicked(null)}>
              All
            </TagChip>
            {kinds.map((item) => (
              <TagChip
                key={item}
                on={kind === item}
                onClick={() => setPicked(kind === item ? null : item)}
              >
                {RESOURCE_KIND_LABEL[item]}
              </TagChip>
            ))}
          </div>
        ) : null}
        {words && !found ? (
          <p className="text-muted-foreground py-6 text-center text-[13px]">
            Nothing matches &ldquo;{search.trim()}&rdquo;
          </p>
        ) : null}
        <div className="space-y-5">
          {/* Files and photos */}
          <section
            aria-label="Files"
            className="space-y-2.5"
            hidden={!showsFiles || (Boolean(words) && !shownFiles.length)}
          >
            {empty && !canChange ? (
              <p className="text-muted-foreground text-xs">No files yet.</p>
            ) : empty ? (
              <button
                type="button"
                onClick={() => picker?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-black/15 bg-white/60 px-4 py-6 text-center transition-colors hover:border-black/30 hover:bg-white"
              >
                <ImagePlus className="text-muted-foreground mb-1 size-5" />
                <span className="text-[13px] font-medium">
                  Paste a screenshot, drop files here, or click to upload
                </span>
                <span className="text-muted-foreground text-xs">
                  Photos, PDFs, docs, MD files, anything up to {UPLOAD_MAX_TEXT}
                </span>
              </button>
            ) : (
              <>
                {photos.length || photoUploads.length ? (
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                    {photos.map((file) => (
                      <li
                        key={file.id}
                        className="group relative aspect-square overflow-hidden rounded-xl bg-black/[0.06]"
                      >
                        <button
                          type="button"
                          aria-label={`Open ${file.name}`}
                          title={file.name}
                          onClick={() => view(file)}
                          className="absolute inset-0"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={resourceUrl(file)}
                            alt={file.name}
                            loading="lazy"
                            draggable={false}
                            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </button>
                        {canRemove(file) ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon-xs"
                            aria-label={`Remove ${file.name}`}
                            onClick={() => setRemoving(file)}
                            className={cn(
                              "absolute top-1.5 right-1.5 bg-white/90 shadow-sm hover:bg-white",
                              HOVER_TOOL,
                            )}
                          >
                            <X />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                    {photoUploads.map((item) => (
                      <li
                        key={item.key}
                        className="relative aspect-square overflow-hidden rounded-xl bg-black/[0.06]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.url}
                          alt={item.file.name}
                          className="size-full object-cover opacity-60"
                        />
                        <Progress sent={item.sent} size={item.file.size} />
                      </li>
                    ))}
                  </ul>
                ) : null}

                {others.length || otherUploads.length ? (
                  <ul className="space-y-1.5">
                    {others.map((file) => {
                      const opens = opensInBrowser(file);
                      return (
                        <li
                          key={file.id}
                          className="group flex items-center gap-2.5 rounded-xl bg-white p-2 pr-1.5"
                        >
                          <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                            <FileIcon file={file} className="size-4" />
                          </span>
                          <a
                            href={resourceUrl(file, !opens)}
                            target={opens ? "_blank" : undefined}
                            rel="noopener noreferrer"
                            onClick={(event) => {
                              if (
                                !opensLarge(file) ||
                                event.metaKey ||
                                event.ctrlKey
                              )
                                return;
                              event.preventDefault();
                              view(file);
                            }}
                            className="min-w-0 flex-1"
                          >
                            <span className="block truncate text-[13px] font-medium hover:underline">
                              {file.name}
                            </span>
                            <span className="text-muted-foreground block truncate text-[11px] tabular-nums">
                              {fileSize(file.size)}
                              {` · ${dayFormat.format(new Date(file.createdAt))}`}
                              {file.fromChat ? " · From chat" : null}
                            </span>
                          </a>
                          {file.addedByName ? (
                            <span className="text-muted-foreground flex max-w-32 shrink-0 items-center gap-1.5 text-xs">
                              <Face
                                name={file.addedByName}
                                photo={file.addedByPhoto}
                              />
                              <span className="truncate max-sm:sr-only">
                                {file.addedByName}
                              </span>
                            </span>
                          ) : null}
                          <Button asChild variant="outline" size="icon-sm">
                            <a
                              href={resourceUrl(file, true)}
                              aria-label={`Download ${file.name}`}
                            >
                              <Download />
                            </a>
                          </Button>
                          {canRemove(file) ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Remove ${file.name}`}
                              onClick={() => setRemoving(file)}
                              className={cn(
                                "text-muted-foreground hover:bg-destructive/10 hover:text-destructive",
                                HOVER_TOOL,
                              )}
                            >
                              <X />
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                    {otherUploads.map((item) => (
                      <li
                        key={item.key}
                        className="relative flex items-center gap-2.5 overflow-hidden rounded-xl bg-white p-2"
                      >
                        <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                          <FileIcon file={item.file} className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">
                            {item.file.name}
                          </span>
                          <span className="text-muted-foreground block text-[11px] tabular-nums">
                            Uploading{" "}
                            {Math.round(
                              (item.sent / Math.max(1, item.file.size)) * 100,
                            )}
                            %
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className="bg-gd-green absolute bottom-0 left-0 h-0.5 transition-[width] duration-200"
                          style={{
                            width: `${Math.round((item.sent / Math.max(1, item.file.size)) * 100)}%`,
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}

                {canChange && !words && !kind ? (
                  <p className="text-muted-foreground text-xs">
                    Paste a screenshot or drop files anywhere here to add more.
                  </p>
                ) : null}
              </>
            )}
          </section>

          {/* Links */}
          <section
            aria-label="Links"
            className={cn(
              "space-y-2",
              showsFiles &&
                (!words || shownFiles.length) &&
                "border-t border-black/[0.07] pt-4",
            )}
            hidden={!showsLinks || (Boolean(words) && !shownLinks.length)}
          >
            <h3 className="text-muted-foreground text-xs font-medium">Links</h3>
            {items.length ? (
              <ul className="-mx-2">
                {shownLinks.map((item) => (
                  <LinkRow
                    key={`${item.video}-${item.value}`}
                    item={item}
                    canChange={canChange}
                    onRename={(title) => renameLink(item, title)}
                    onRemove={() => removeLink(item)}
                  />
                ))}
              </ul>
            ) : !canChange ? (
              <p className="text-muted-foreground text-xs">No links yet.</p>
            ) : null}
            {canChange && !words ? (
              <AddLink
                value={newLink}
                onChange={setNewLink}
                askTitle={askTitle}
                onPasteLinks={takeLinks}
                onAdd={(entry) => {
                  addLinks([entry]);
                  setNewLink({ url: "", title: "" });
                }}
              />
            ) : null}
          </section>

          {/* Keys */}
          <section
            aria-label="Keys and logins"
            className={cn(
              !kind &&
                (!words || shownFiles.length || shownLinks.length) &&
                "border-t border-black/[0.07] pt-4",
            )}
            hidden={!showsKeys || (Boolean(words) && !shownKeys?.length)}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-muted-foreground text-xs font-medium">
                Keys and logins
              </h3>
              {keys && !addingKey && canChange ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground -my-1"
                  onClick={() => setAddingKey(true)}
                >
                  <Plus />
                  Add
                </Button>
              ) : null}
            </div>
            {keys && shownKeys ? (
              <>
                {!keys.length && !addingKey ? (
                  <p className="text-muted-foreground mt-1.5 text-xs leading-5">
                    Envs, passwords, logins for any platform. Stored encrypted;
                    only the people on this {home.kind} can see them.
                  </p>
                ) : null}
                <KeyList
                  scope={home}
                  secrets={shownKeys}
                  adding={addingKey}
                  onAdding={setAddingKey}
                />
              </>
            ) : (
              <p className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-xs">
                <Lock className="size-3.5" />
                Only the people on this task can see its keys.
              </p>
            )}
          </section>
        </div>
      </div>

      {dragging ? (
        <div className="border-gd-green bg-gd-green/10 pointer-events-none absolute inset-0 grid place-items-center rounded-2xl border-2 border-dashed backdrop-blur-[1px]">
          <span className="rounded-full bg-white px-3 py-1.5 text-[13px] font-medium shadow-sm">
            Drop to add to Resources
          </span>
        </div>
      ) : null}

      <ImageViewer open={viewing} onChange={setViewing} link={resourceUrl} />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        question={`Remove ${removing?.name ?? "this file"}?`}
        note="It is deleted for everyone, for good."
        confirm="Remove"
        pending={removingNow}
        onConfirm={confirmRemove}
      />
    </section>
  );
}

function Progress({ sent, size }: { sent: number; size: number }) {
  const percent = Math.round((sent / Math.max(1, size)) * 100);
  return (
    <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/70">
      <span
        className="bg-gd-green block h-full transition-[width] duration-200"
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

function LinkRow({
  item,
  canChange,
  onRename,
  onRemove,
}: {
  item: LinkItem;
  canChange: boolean;
  onRename: (title: string) => void;
  onRemove: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const href = safeHref(item.value);
  const about = describeLink(item.value);
  const Icon = item.video ? Video : LINK_ICON[about.kind];
  const name = item.title || about.label;

  function startEditing() {
    setTitle(item.title);
    setEditing(true);
  }

  function finish(save: boolean) {
    if (save) onRename(title);
    setEditing(false);
  }

  return (
    <li className="group hover:bg-background/70 flex items-center gap-2.5 rounded-lg px-2 py-1.5">
      {about.brand ? (
        <span
          className="grid size-7 shrink-0 place-items-center rounded-md"
          style={{ backgroundColor: `${about.brand.color}1a` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={about.brand.logo}
            alt=""
            className="size-4"
            draggable={false}
          />
        </span>
      ) : (
        <span className="text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md bg-white">
          <Icon className="size-3.5" />
        </span>
      )}
      {editing ? (
        <input
          autoFocus
          aria-label="Link title"
          value={title}
          maxLength={120}
          placeholder={about.label}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish(true);
            }
            if (event.key === "Escape") finish(false);
          }}
          // Leaving for another app keeps the box open; leaving within the page saves.
          onBlur={() => {
            if (document.hasFocus()) finish(true);
          }}
          className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-7 min-w-0 flex-1 rounded-md border bg-white px-2 text-[13px] outline-none focus-visible:ring-[3px]"
        />
      ) : href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={href}
          className="flex min-w-0 flex-1 items-baseline gap-2 text-[13px]"
        >
          <span className="min-w-0 truncate font-medium hover:underline">
            {name}
          </span>
          {item.title ? (
            <span className="text-muted-foreground shrink-0 text-xs">
              {about.label}
            </span>
          ) : (
            <>
              {item.video && about.kind !== "video" ? (
                <span className="text-muted-foreground shrink-0 text-[11px]">
                  Video
                </span>
              ) : null}
              <span className="text-muted-foreground min-w-0 truncate text-xs">
                {about.rest || href.replace(/^https?:\/\//, "")}
              </span>
            </>
          )}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[13px]">
          {item.title || item.value}
        </span>
      )}
      {!editing && canChange ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={`Rename ${name}`}
              className={HOVER_TOOL}
              onClick={startEditing}
            >
              <Pencil />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {item.title ? "Rename" : "Give it a title"}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {href && !editing ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={`Copy ${name} link`}
              className={HOVER_TOOL}
              onClick={() =>
                navigator.clipboard
                  .writeText(href)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => toast.error("Could not copy the link"))
              }
            >
              {copied ? <Check className="text-gd-green" /> : <Copy />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Copy link</TooltipContent>
        </Tooltip>
      ) : null}
      {!editing && canChange ? (
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={`Remove ${name}`}
          className={HOVER_TOOL}
          onClick={onRemove}
        >
          <X />
        </Button>
      ) : null}
    </li>
  );
}

// Paste a link, then give it a title. Enter adds it; the title can be left empty.
function AddLink({
  value,
  onChange,
  askTitle,
  onPasteLinks,
  onAdd,
}: {
  value: NewLink;
  onChange: (value: NewLink) => void;
  askTitle: number;
  onPasteLinks: (text: string) => number;
  onAdd: (entry: NewLink) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const url = value.url.trim();
  const ready = Boolean(url && safeHref(url) && linksIn(url).length === 1);
  const about = ready ? describeLink(url) : null;

  useEffect(() => {
    if (askTitle) titleBox.current?.focus();
  }, [askTitle]);

  const add = () => {
    if (!ready) return;
    onAdd({ url: linksIn(url)[0], title: value.title });
  };
  const clear = () => onChange({ url: "", title: "" });

  return (
    <div
      ref={box}
      className="space-y-1.5"
      onBlur={(event) => {
        // Clicking elsewhere on the page adds what is in the box; going to
        // another app (to copy a title) leaves it waiting.
        if (box.current?.contains(event.relatedTarget as Node | null)) return;
        if (!document.hasFocus()) return;
        if (ready) add();
      }}
    >
      <InputGroup className="h-9 bg-white md:h-8">
        <InputGroupAddon>
          <Plus />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Add a link"
          value={value.url}
          maxLength={2000}
          placeholder="Paste any link: Kutshot, Notion, Google Docs, Figma…"
          onChange={(event) => onChange({ ...value, url: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Escape") clear();
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (ready) titleBox.current?.focus();
            else if (onPasteLinks(value.url) > 1)
              onChange({ url: "", title: "" });
          }}
          onPaste={(event) => {
            // Into an empty box: one link waits for its title, several are added.
            const pasted = event.clipboardData.getData("text");
            if (url || !pasted.trim()) return;
            if (onPasteLinks(pasted)) event.preventDefault();
          }}
        />
        {url ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label="Clear" onClick={clear}>
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {ready ? (
        <InputGroup className="h-9 bg-white md:h-8">
          <InputGroupAddon>
            <Type />
          </InputGroupAddon>
          <InputGroupInput
            ref={titleBox}
            aria-label="Link title"
            value={value.title}
            maxLength={120}
            placeholder={`Give it a title, like "Login bug walkthrough" (optional)`}
            onChange={(event) =>
              onChange({ ...value, title: event.target.value })
            }
            onKeyDown={(event) => {
              if (event.key === "Escape") clear();
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            {about ? (
              <span className="text-muted-foreground hidden text-xs sm:inline">
                {about.label}
              </span>
            ) : null}
            <InputGroupButton variant="default" size="xs" onClick={add}>
              Add
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      ) : null}
    </div>
  );
}

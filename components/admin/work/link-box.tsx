"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  FileText,
  Link2,
  Palette,
  Pencil,
  Plus,
  Presentation,
  Sheet,
  Type,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { GithubMark } from "@/components/common/github-mark";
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
  describeLink,
  withNewLinks,
  type LinkChange,
  type LinkKind,
  type NewLink,
} from "@/lib/work/resources";
import { linkList, safeHref } from "@/lib/work/tasks";

type LinkItem = { value: string; video: boolean; title: string };

export const HOVER_TOOL =
  "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";

const LINK_ICON: Record<
  LinkKind,
  React.ComponentType<{ className?: string }>
> = {
  video: Video,
  doc: FileText,
  sheet: Sheet,
  slides: Presentation,
  design: Palette,
  code: Code2,
  link: Link2,
};

// Each line is a link; a line with links and words keeps just the links.
function linksIn(text: string) {
  return linkList(text).flatMap(
    (line) => line.match(/https?:\/\/\S+/gi) ?? [line],
  );
}

const NO_LINK: NewLink = { url: "", title: "" };

export type LinkBox = ReturnType<typeof useLinks>;

// The links of a task, a project or a portfolio project, and the box to add one.
export function useLinks({
  videoUrl,
  links,
  linkTitles,
  onLinks,
  hasVideo,
}: {
  videoUrl: string;
  links: string;
  linkTitles: Record<string, string>;
  onLinks: (next: LinkChange) => void;
  hasVideo: boolean;
}) {
  const [newLink, setNewLink] = useState(NO_LINK);
  const [askTitle, setAskTitle] = useState(0);
  const items: LinkItem[] = [
    ...(videoUrl.trim() ? [{ value: videoUrl.trim(), video: true }] : []),
    ...linkList(links).map((value) => ({ value, video: false })),
  ].map((item) => ({ ...item, title: linkTitles[item.value] ?? "" }));

  // The first video link becomes the task's video; the rest go in the links.
  function addLinks(entries: NewLink[]) {
    const next = withNewLinks(
      { videoUrl, links, linkTitles },
      entries,
      hasVideo,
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

  return {
    items,
    newLink,
    setNewLink,
    askTitle,
    addLinks,
    removeLink,
    renameLink,
    takeLinks,
  };
}

export function LinkRows({
  box,
  items = box.items,
  canChange,
  className,
}: {
  box: LinkBox;
  // Fewer than all of them, while searching.
  items?: LinkItem[];
  canChange: boolean;
  className?: string;
}) {
  return (
    <ul className={className}>
      {items.map((item) => (
        <LinkRow
          key={`${item.video}-${item.value}`}
          item={item}
          canChange={canChange}
          onRename={(title) => box.renameLink(item, title)}
          onRemove={() => box.removeLink(item)}
        />
      ))}
    </ul>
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
  const Icon = item.video
    ? Video
    : about.label === "GitHub"
      ? GithubMark
      : LINK_ICON[about.kind];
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
export function AddLink({
  box: { newLink: value, setNewLink: onChange, askTitle, takeLinks, addLinks },
}: {
  box: LinkBox;
}) {
  const place = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const url = value.url.trim();
  const ready = Boolean(url && safeHref(url) && linksIn(url).length === 1);
  const about = ready ? describeLink(url) : null;

  useEffect(() => {
    if (askTitle) titleBox.current?.focus();
  }, [askTitle]);

  const clear = () => onChange(NO_LINK);
  const add = () => {
    if (!ready) return;
    addLinks([{ url: linksIn(url)[0], title: value.title }]);
    clear();
  };

  return (
    <div
      ref={place}
      className="space-y-1.5"
      onBlur={(event) => {
        // Clicking elsewhere on the page adds what is in the box; going to
        // another app (to copy a title) leaves it waiting.
        if (place.current?.contains(event.relatedTarget as Node | null)) return;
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
            else if (takeLinks(value.url) > 1) clear();
          }}
          onPaste={(event) => {
            // Into an empty box: one link waits for its title, several are added.
            const pasted = event.clipboardData.getData("text");
            if (url || !pasted.trim()) return;
            if (takeLinks(pasted)) event.preventDefault();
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

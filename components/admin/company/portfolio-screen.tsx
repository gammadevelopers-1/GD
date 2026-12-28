"use client";

import { useState, useTransition } from "react";
import { Globe, Images, Pencil, Plus, Trash2 } from "lucide-react";

import { deletePortfolio } from "@/app/(admin)/portfolio/actions";
import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import {
  FilePreview,
  PortfolioForm,
} from "@/components/admin/company/portfolio-form";
import { LoginButton } from "@/components/admin/company/portfolio-login";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { RowActions, type RowAction } from "@/components/admin/row-actions";
import { ConfirmDialog, FormDialog } from "@/components/admin/sales/controls";
import { GithubMark } from "@/components/common/github-mark";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { fileKind } from "@/lib/chat/messages";
import type { PortfolioItem } from "@/lib/company/files";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import { linkList } from "@/lib/work/tasks";

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_5.5rem_4.5rem] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_6rem_8rem_4.5rem]";

export function PortfolioScreen({ items }: { items: PortfolioItem[] }) {
  const words = useQuery().trim().toLowerCase();
  const [editing, setEditing] = useState<PortfolioItem | "new" | null>(null);
  const shown = items.filter((item) =>
    `${item.name} ${item.notes} ${item.liveUrl} ${item.repoUrl} ${Object.values(item.linkTitles).join(" ")}`
      .toLowerCase()
      .includes(words),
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
        <div className={cn(PANEL, "overflow-hidden bg-white")}>
          <div
            className={cn(
              COLUMNS,
              "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs md:grid",
            )}
          >
            <span>Project</span>
            <span>Live link</span>
            <span>GitHub</span>
            <span>Demo login</span>
            <span className="max-xl:hidden">Resources</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((item) => (
              <Row key={item.id} item={item} onEdit={() => setEditing(item)} />
            ))}
          </ul>
        </div>
      ) : words ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing matches.
        </p>
      ) : (
        <EmptyState
          icon={Images}
          title="No projects yet"
          description="Add one with its links, demo login, pictures and videos."
        />
      )}
      <PortfolioDialog item={editing} onClose={() => setEditing(null)} />
    </>
  );
}

export function PortfolioDialog({
  item,
  onClose,
}: {
  item: PortfolioItem | "new" | null;
  onClose: () => void;
}) {
  return (
    <FormDialog
      open={item !== null}
      onClose={onClose}
      title={item === "new" ? "Add project" : "Edit project"}
      wide
    >
      {item ? (
        <PortfolioForm item={item === "new" ? null : item} onDone={onClose} />
      ) : null}
    </FormDialog>
  );
}

const isGithub = (url: string) =>
  /^https?:\/\/(www\.)?github\.com\//i.test(url);
// "github.com/team/site" shows as "team/site".
const shortLink = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/^github\.com\//i, "")
    .replace(/\/$/, "");

export function OutsideLink({
  href,
  icon: Icon = isGithub(href) ? GithubMark : Globe,
}: {
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={href}
      className={cn(
        "relative z-1 inline-flex max-w-full min-w-0 items-center gap-1.5 rounded text-[13px] hover:underline",
        FOCUS_RING,
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="truncate">{shortLink(href)}</span>
    </a>
  );
}

// Edit, delete, and on a phone also the links.
export function PortfolioActions({
  item,
  onEdit,
  onDeleted,
}: {
  item: PortfolioItem;
  onEdit: () => void;
  onDeleted?: () => void;
}) {
  const canChange = useCanChange();
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const actions: RowAction[] = [];
  if (item.liveUrl)
    actions.push({
      label: "Open the live site",
      icon: Globe,
      href: item.liveUrl,
      opens: "outside",
      phone: true,
    });
  if (item.repoUrl)
    actions.push({
      label: "Open GitHub",
      icon: GithubMark,
      href: item.repoUrl,
      opens: "outside",
      phone: true,
    });
  if (canChange)
    actions.push(
      { label: "Edit", icon: Pencil, run: onEdit },
      {
        label: "Delete",
        icon: Trash2,
        danger: true,
        run: () => setAsking(true),
      },
    );

  const remove = () =>
    start(async () => {
      const result = await deletePortfolio(item.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "The project was not deleted. Try again.");
        return;
      }
      toast.success(`${item.name} deleted`);
      setAsking(false);
      onDeleted?.();
    });

  return (
    <>
      <RowActions name={item.name} actions={actions} className="justify-end" />
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${item.name}?`}
        note="Its files, links, notes and demo login are deleted for good."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </>
  );
}

const count = (number: number, word: string) =>
  number ? `${number} ${word}${number === 1 ? "" : "s"}` : null;

function Row({ item, onEdit }: { item: PortfolioItem; onEdit: () => void }) {
  const cover =
    item.files.find((file) => fileKind(file) === "image") ??
    item.files.find((file) => fileKind(file) === "video");
  const resources = [
    count(item.files.length, "file"),
    count(linkList(item.links).length, "link"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li
      className={cn(
        COLUMNS,
        "relative py-2.5 text-[13px] transition-colors duration-150 hover:bg-black/[0.025]",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="bg-muted relative h-10 w-16 shrink-0 overflow-hidden rounded-lg">
          {cover ? (
            <FilePreview file={cover} className="object-top" />
          ) : (
            <span className="text-muted-foreground grid size-full place-items-center text-base font-semibold">
              {item.name.slice(0, 1).toUpperCase()}
            </span>
          )}
        </span>
        <span className="min-w-0">
          <HoverLink
            href={`/portfolio/${item.id}`}
            className="focus-visible:after:ring-ring/50 block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset"
          >
            {item.name}
          </HoverLink>
          <span className="text-muted-foreground block truncate tabular-nums xl:hidden">
            {resources}
          </span>
        </span>
      </span>
      <span className="hidden min-w-0 md:block">
        {item.liveUrl ? <OutsideLink href={item.liveUrl} icon={Globe} /> : null}
      </span>
      <span className="hidden min-w-0 md:block">
        {item.repoUrl ? <OutsideLink href={item.repoUrl} /> : null}
      </span>
      <span className="relative z-1 hidden md:block">
        {item.hasLogin ? <LoginButton id={item.id} name={item.name} /> : null}
      </span>
      <span className="text-muted-foreground hidden truncate tabular-nums xl:block">
        {resources}
      </span>
      <div className="relative z-1">
        <PortfolioActions item={item} onEdit={onEdit} />
      </div>
    </li>
  );
}

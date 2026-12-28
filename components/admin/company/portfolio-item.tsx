"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Globe } from "lucide-react";

import { savePortfolioLinks } from "@/app/(admin)/portfolio/actions";
import { useCanChange } from "@/components/admin/can-change";
import { LoginButton } from "@/components/admin/company/portfolio-login";
import {
  OutsideLink,
  PortfolioActions,
  PortfolioDialog,
} from "@/components/admin/company/portfolio-screen";
import { PageHeading } from "@/components/admin/page-heading";
import { TaskResources } from "@/components/admin/work/task-resources";
import { toast } from "@/components/ui/sonner";
import { PANEL } from "@/lib/admin-ui";
import type { PortfolioItem } from "@/lib/company/files";
import { cn } from "@/lib/utils";
import type { LinkChange } from "@/lib/work/resources";

export function PortfolioItemScreen({
  item,
  me,
}: {
  item: PortfolioItem;
  me: string;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const [editing, setEditing] = useState(false);
  const saved = { links: item.links, linkTitles: item.linkTitles };
  const [seen, setSeen] = useState(JSON.stringify(saved));
  const [links, setLinks] = useState(saved);

  if (seen !== JSON.stringify(saved)) {
    setSeen(JSON.stringify(saved));
    setLinks(saved);
  }

  async function change(next: LinkChange) {
    const after = {
      links: next.links ?? links.links,
      linkTitles: next.linkTitles ?? links.linkTitles,
    };
    setLinks(after);
    const result = await savePortfolioLinks(
      item.id,
      after.links,
      after.linkTitles,
    ).catch(() => null);
    if (result?.ok) return;
    setLinks(links);
    toast.error(result?.error ?? "The links were not saved. Try again.");
  }

  const details = [
    item.liveUrl && {
      label: "Live link",
      value: <OutsideLink href={item.liveUrl} icon={Globe} />,
    },
    item.repoUrl && {
      label: "GitHub",
      value: <OutsideLink href={item.repoUrl} />,
    },
    item.hasLogin && {
      label: "Demo login",
      value: <LoginButton id={item.id} name={item.name} className="mt-0.5" />,
    },
    item.notes && { label: "Notes", value: <Notes text={item.notes} /> },
  ].filter((detail) => detail !== "" && detail !== false);

  return (
    <>
      <PageHeading
        title={item.name}
        action={
          <PortfolioActions
            item={item}
            onEdit={() => setEditing(true)}
            onDeleted={() => router.replace("/portfolio")}
          />
        }
      />
      <div
        className={cn(
          "grid items-start gap-5",
          details.length && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]",
        )}
      >
        {details.length ? (
          <dl className={cn(PANEL, "grid gap-4 bg-white p-5 text-sm")}>
            {details.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-muted-foreground mb-1 text-xs">{label}</dt>
                <dd className="min-w-0">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <TaskResources
          home={{ kind: "portfolio", id: item.id }}
          me={me}
          onTask={canChange}
          files={item.files}
          videoUrl=""
          links={links.links}
          linkTitles={links.linkTitles}
          onLinks={(next) => void change(next)}
        />
      </div>
      <PortfolioDialog
        item={editing ? { ...item, ...links } : null}
        onClose={() => setEditing(false)}
      />
    </>
  );
}

function Notes({ text }: { text: string }) {
  return (
    <p className="leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap">
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
        index % 2 ? (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-gd-green-ink hover:underline"
          >
            {part.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

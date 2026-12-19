import Link from "next/link";
import type { ReactNode } from "react";

import { BrandLogo } from "@/components/common/brand-logo";
import { KindHeader, type PageKind } from "@/components/admin/sales/parts";
import { DocView } from "@/components/portal/doc-view";
import { Button } from "@/components/ui/button";
import { PANEL } from "@/lib/admin-ui";
import { docIsEmpty, type Doc } from "@/lib/sales/brief";
import { cn } from "@/lib/utils";

export const HIDDEN = { index: false, follow: false } as const;

export function SharedPage({
  kind,
  portalHref,
  eyebrow,
  children,
  doc,
  files,
}: {
  kind: PageKind;
  portalHref: string;
  eyebrow: string;
  children: ReactNode;
  doc: Doc;
  files: number;
}) {
  return (
    <main className="bg-gd-light-background min-h-dvh px-4 pt-5 pb-12 sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-[760px]">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Gamma Developers" className="shrink-0">
            <BrandLogo tone="dark" className="h-[18px] w-auto" priority />
          </Link>
          <Button
            asChild
            variant="admin-secondary"
            size="admin-sm"
            className="text-[12.5px]"
          >
            <Link href={portalHref}>Open in portal</Link>
          </Button>
        </header>

        <KindHeader kind={kind} className="mt-6 rounded-[20px] sm:mt-9">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] tracking-[0.16em] text-black/55 uppercase">
              {eyebrow}
            </p>
            {children}
          </div>
        </KindHeader>

        <article
          className={cn(PANEL, "mt-4 bg-white px-5 py-6 sm:px-9 sm:py-8")}
        >
          {docIsEmpty(doc) ? (
            <p className="text-[14px] text-black/50">Nothing written yet.</p>
          ) : (
            <DocView doc={doc} />
          )}
          {files ? (
            <p className="mt-6 border-t border-black/[0.07] pt-4 text-[13px] text-black/55">
              {files === 1 ? "1 file is" : `${files} files are`} in the portal.
            </p>
          ) : null}
        </article>
      </div>
    </main>
  );
}

export function SharedTitle({
  title,
  role,
  pill,
}: {
  title: string;
  role: string | null;
  pill?: ReactNode;
}) {
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-display text-gd-light-headline text-[1.85rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words sm:text-[2.5rem]">
          {title}
        </h1>
        {pill}
      </div>
      {role ? <p className="mt-2 text-[15px] text-black/60">{role}</p> : null}
    </>
  );
}

export function SharedFacts({
  items,
}: {
  items: { icon: ReactNode; content: ReactNode }[];
}) {
  if (!items.length) return null;
  return (
    <ul className="mt-5 space-y-2 text-[14px] text-black/75 tabular-nums">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-2.5">
          {item.icon}
          <span>{item.content}</span>
        </li>
      ))}
    </ul>
  );
}

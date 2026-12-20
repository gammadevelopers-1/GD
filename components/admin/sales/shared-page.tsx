import type { ReactNode } from "react";
import Link from "next/link";

import { MEETING_TINT } from "@/components/admin/sales/parts";
import { BrandLogo } from "@/components/common/brand-logo";
import { DocView } from "@/components/portal/doc-view";
import { Button } from "@/components/ui/button";
import { docIsEmpty, type Doc } from "@/lib/sales/brief";
import { cn } from "@/lib/utils";

export const HIDDEN = { index: false, follow: false } as const;

const TINT = {
  meeting: MEETING_TINT,
  person: "bg-[oklch(0.97_0.014_155)]",
} as const;

export function SharedPage({
  kind,
  portalHref,
  eyebrow,
  children,
  doc,
  files,
}: {
  kind: keyof typeof TINT;
  portalHref: string;
  eyebrow: string;
  children: ReactNode;
  doc: Doc;
  files: number;
}) {
  return (
    <main
      data-sales="page"
      className="bg-background text-foreground min-h-dvh px-4 pt-5 pb-12 sm:px-6 sm:pt-8"
    >
      <div className="mx-auto max-w-[760px]">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Gamma Developers" className="shrink-0">
            <BrandLogo tone="dark" className="h-[18px] w-auto" priority />
          </Link>
          <Button asChild variant="outline" size="lg">
            <Link href={portalHref}>Open in portal</Link>
          </Button>
        </header>

        <section
          className={cn("mt-6 rounded-2xl p-5 sm:mt-8 sm:p-6", TINT[kind])}
        >
          <p className="text-muted-foreground text-[13px] leading-5">
            {eyebrow}
          </p>
          {children}
        </section>

        <article className="mt-8 px-1 sm:px-6">
          {docIsEmpty(doc) ? (
            <p className="text-muted-foreground text-sm">
              Nothing written yet.
            </p>
          ) : (
            <DocView doc={doc} />
          )}
          {files ? (
            <p className="text-muted-foreground border-border mt-6 border-t pt-4 text-[13px]">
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
      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl leading-8 font-semibold tracking-[-0.03em] break-words sm:text-[28px] sm:leading-9">
          {title}
        </h1>
        {pill}
      </div>
      {role ? (
        <p className="text-muted-foreground mt-0.5 text-[15px] leading-6">
          {role}
        </p>
      ) : null}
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
    <ul className="mt-4 space-y-1.5 text-sm tabular-nums">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-2.5">
          {item.icon}
          <span>{item.content}</span>
        </li>
      ))}
    </ul>
  );
}

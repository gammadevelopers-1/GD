"use client";

import { IdeaEditor } from "@/components/admin/projects/idea-editor";
import { DocView } from "@/components/portal/doc-view";
import { PANEL } from "@/lib/admin-ui";
import { DRAFT_STATE, useDraft } from "@/lib/hooks/use-draft";
import { ideaDocIsEmpty, type IdeaDoc } from "@/lib/projects/idea-doc";
import { cn } from "@/lib/utils";

type Draft = { doc: IdeaDoc; seen: string | null };

// A page of text that saves itself while it is written. Others only read it.
export function WrittenPage({
  id,
  title,
  doc,
  savedAt,
  canChange,
  placeholder,
  empty,
  save,
}: {
  id: string;
  title: string;
  doc: IdeaDoc;
  savedAt: string | null;
  canChange: boolean;
  placeholder: string;
  // For someone who can only read, while nothing is written.
  empty: string;
  save: (
    doc: string,
    seen: string | null,
  ) => Promise<{ ok: true; data: string } | { ok: false; error: string }>;
}) {
  const draft = useDraft<Draft>(id, { doc, seen: savedAt }, (now) =>
    save(JSON.stringify(now.doc), now.seen),
  );

  return (
    <section
      aria-label={title}
      className={cn(PANEL, "min-w-0 rounded-2xl bg-white")}
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-2.5 sm:px-5">
        <h2 className="text-base font-semibold">{title}</h2>
        {canChange ? (
          <p
            role="status"
            className={cn(
              "text-[13px]",
              draft.problem ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {draft.problem || DRAFT_STATE[draft.state]}
          </p>
        ) : null}
      </div>
      {canChange ? (
        <div className="[&_.idea-prose]:min-h-[45dvh] [&_.idea-prose>:first-child]:mt-0!">
          <IdeaEditor
            initialDoc={draft.first.doc}
            editable
            placeholder={placeholder}
            onChange={(next) => draft.change({ doc: next as IdeaDoc })}
          />
        </div>
      ) : ideaDocIsEmpty(doc) ? (
        <p className="text-muted-foreground px-5 py-8 text-center text-sm">
          {empty}
        </p>
      ) : (
        <div className="px-5 py-4">
          <DocView doc={doc} />
        </div>
      )}
    </section>
  );
}

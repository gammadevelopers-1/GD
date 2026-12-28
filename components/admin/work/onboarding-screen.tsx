"use client";

import { useState } from "react";

import {
  saveGuide,
  saveOnboardingLinks,
} from "@/app/(admin)/tasks/projects/[id]/onboarding/actions";
import { useCanChange } from "@/components/admin/can-change";
import { IdeaEditor } from "@/components/admin/projects/idea-editor";
import { TaskResources } from "@/components/admin/work/task-resources";
import { DocView } from "@/components/portal/doc-view";
import { toast } from "@/components/ui/sonner";
import type { Onboarding } from "@/data/onboarding";
import { PANEL } from "@/lib/admin-ui";
import { DRAFT_STATE, useDraft } from "@/lib/hooks/use-draft";
import { ideaDocIsEmpty, type IdeaDoc } from "@/lib/projects/idea-doc";
import { cn } from "@/lib/utils";
import type { LinkChange } from "@/lib/work/resources";

type Draft = { doc: IdeaDoc; seen: string | null };

// Everything someone new needs to start on the project.
export function OnboardingScreen({
  projectId,
  me,
  saved,
}: {
  projectId: string;
  me: string;
  saved: Onboarding;
}) {
  const canChange = useCanChange();
  const draft = useDraft<Draft>(
    `onboarding-${projectId}`,
    { doc: saved.guide, seen: saved.savedAt },
    ({ doc, seen }) => saveGuide(projectId, JSON.stringify(doc), seen),
  );
  const [links, setLinks] = useState({
    links: saved.links,
    linkTitles: saved.linkTitles,
  });

  async function change(next: LinkChange) {
    const before = links;
    const after = {
      links: next.links ?? before.links,
      linkTitles: next.linkTitles ?? before.linkTitles,
    };
    setLinks(after);
    const result = await saveOnboardingLinks(
      projectId,
      after.links,
      after.linkTitles,
    ).catch(() => null);
    if (result?.ok) return;
    setLinks(before);
    toast.error(result?.error ?? "The links were not saved. Try again.");
  }

  return (
    <>
      <h1 className="font-display text-foreground mb-5 text-2xl leading-8 font-semibold tracking-[-0.035em]">
        Onboarding
      </h1>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section
          aria-label="Guide"
          className={cn(PANEL, "min-w-0 rounded-2xl bg-white")}
        >
          <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold">Guide</h2>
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
                placeholder="What the project is, the rules, how to run it, who to ask."
                onChange={(next) => draft.change({ doc: next as IdeaDoc })}
              />
            </div>
          ) : ideaDocIsEmpty(saved.guide) ? (
            <p className="text-muted-foreground px-5 py-8 text-center text-sm">
              Nobody wrote a guide yet.
            </p>
          ) : (
            <div className="px-5 py-4">
              <DocView doc={saved.guide} />
            </div>
          )}
        </section>
        <div data-sales>
          <TaskResources
            home={{ kind: "onboarding", id: projectId }}
            title="Videos, files and links"
            me={me}
            onTask
            files={saved.files}
            videoUrl=""
            links={links.links}
            linkTitles={links.linkTitles}
            onLinks={(next) => void change(next)}
          />
        </div>
      </div>
    </>
  );
}

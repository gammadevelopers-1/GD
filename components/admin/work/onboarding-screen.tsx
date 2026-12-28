"use client";

import { useState } from "react";

import {
  saveGuide,
  saveOnboardingLinks,
} from "@/app/(admin)/tasks/projects/[id]/onboarding/actions";
import { useCanChange } from "@/components/admin/can-change";
import { TaskResources } from "@/components/admin/work/task-resources";
import { WrittenPage } from "@/components/admin/written-page";
import { toast } from "@/components/ui/sonner";
import type { Onboarding } from "@/data/onboarding";
import type { LinkChange } from "@/lib/work/resources";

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
        <WrittenPage
          id={`onboarding-${projectId}`}
          title="Guide"
          doc={saved.guide}
          savedAt={saved.savedAt}
          canChange={canChange}
          placeholder="What the project is, the rules, how to run it, who to ask."
          empty="Nobody wrote a guide yet."
          save={(doc, seen) => saveGuide(projectId, doc, seen)}
        />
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

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { saveCampaign } from "@/app/(admin)/hiring/actions";
import { Choose, FormField } from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow } from "@/data/hiring";
import { WORK_TYPES } from "@/lib/hiring/fields";

const TYPE_OPTIONS = [
  { value: "", label: "Not said" },
  ...WORK_TYPES.map((type) => ({ value: type, label: type })),
];

export function CampaignForm({
  campaign,
  onDone,
}: {
  campaign: CampaignRow | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(campaign?.title ?? "");
  const [location, setLocation] = useState(campaign?.location ?? "");
  const [workType, setWorkType] = useState(campaign?.workType ?? "Full-time");
  const [about, setAbout] = useState(campaign?.about ?? "");
  const [question, setQuestion] = useState(campaign?.question ?? "");
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            saveCampaign(campaign?.id ?? null, {
              title,
              location,
              workType,
              about,
              question,
            }),
          {
            notice: campaign ? "Campaign saved" : "Campaign created",
            done: (id) => {
              onDone();
              if (!campaign) router.push(`/hiring/${id}`);
            },
          },
        );
      }}
    >
      <FormField label="Role" htmlFor="hiring-title">
        <Input
          id="hiring-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Junior React developer"
          maxLength={120}
          autoFocus
          className="h-9 md:h-8"
        />
      </FormField>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <FormField label="Location" htmlFor="hiring-location">
          <Input
            id="hiring-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Lahore, on-site"
            maxLength={120}
            className="h-9 md:h-8"
          />
        </FormField>
        <FormField label="Type" htmlFor="hiring-type">
          <Choose
            id="hiring-type"
            label="Type"
            value={workType}
            onChange={setWorkType}
            options={TYPE_OPTIONS}
          />
        </FormField>
      </div>
      <FormField label="About the role" htmlFor="hiring-about">
        <Textarea
          id="hiring-about"
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          placeholder={
            "What they will do, what you need from them.\nStart a line with - for a list, and put a heading between stars: *What you'll do*"
          }
          maxLength={8000}
          rows={8}
          className="max-h-[50dvh] min-h-36"
        />
      </FormField>
      <FormField
        label="Question for applicants (optional)"
        htmlFor="hiring-question"
      >
        <Input
          id="hiring-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Write a 4 to 5 line cold message you would send to a prospect."
          maxLength={500}
          className="h-9 md:h-8"
        />
        <p className="text-muted-foreground text-[12px] leading-4">
          Shown on the form with a box to answer in. When set, an answer is
          needed to apply.
        </p>
      </FormField>
      <FormEnd
        pending={pending}
        label={campaign ? "Save" : "Create campaign"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

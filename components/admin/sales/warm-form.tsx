"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";

import {
  addWarmLead,
  searchPeople,
  setWarm,
} from "@/app/(admin)/sales/actions";
import { HoverLink } from "@/components/admin/link-wait";
import {
  Choose,
  DatePicker,
  FormField,
} from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import {
  EMPTY_PERSON,
  ProfileField,
  TextField,
} from "@/components/admin/sales/person-fields";
import { RichField } from "@/components/admin/sales/rich-field";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { EMPTY_DOC } from "@/lib/projects/idea-doc";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import type { Person, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";

const SHOWN = 3;

export function WarmForm({
  options,
  onDone,
  onCancel,
}: {
  options: SalesOptions;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<PersonInput>(EMPTY_PERSON);
  const [notes, setNotes] = useState<unknown>(EMPTY_DOC);
  const [dueOn, setDueOn] = useState("");
  const [missing, setMissing] = useState(false);
  const { pending, problem, save } = useSave();
  const { save: saveKnown, pending: moving } = useSave();
  const [moved, setMoved] = useState<string | null>(null);
  const known = useKnown(value.fullName, value.linkedinUrl);
  const campaigns = options.campaigns.filter((item) => !item.archived);
  const set = (change: Partial<PersonInput>) =>
    setValue((before) => ({ ...before, ...change }));
  const text = (key: keyof PersonInput) => ({
    id: `warm-${key}`,
    value: value[key],
    onChange: (next: string) => set({ [key]: next }),
  });

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const empty = !value.fullName.trim() && !value.linkedinUrl.trim();
        setMissing(empty);
        if (empty) return;
        save(
          () => addWarmLead(value, JSON.parse(JSON.stringify(notes)), dueOn),
          { notice: "Added to Warm leads", done: onDone },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          {...text("fullName")}
          label="Name"
          maxLength={160}
          autoFocus
        />
        <TextField
          {...text("linkedinUrl")}
          label="LinkedIn profile"
          placeholder="linkedin.com/in/name"
          inputMode="url"
        />
        {known.length ? (
          <div className="animate-in fade-in-0 bg-muted rounded-xl px-3 py-2 duration-200 sm:col-span-2">
            <p className="text-muted-foreground text-[13px]">
              Already in Sales
            </p>
            <ul>
              {known.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center justify-between gap-3 py-1"
                >
                  <span className="min-w-0 truncate text-sm">
                    <span className="font-medium">
                      {person.fullName || "No name"}
                    </span>
                    <span className="text-muted-foreground">
                      {[person.company, person.campaign]
                        .filter(Boolean)
                        .map((part) => `, ${part}`)}
                    </span>
                  </span>
                  {person.warm ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="bg-white"
                    >
                      <HoverLink href={`/sales/people/${person.id}`}>
                        Open
                      </HoverLink>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="bg-white"
                      disabled={moving || pending}
                      onClick={() => {
                        setMoved(person.id);
                        saveKnown(() => setWarm(person.id, true), {
                          notice: "Added to Warm leads",
                          loud: true,
                          done: () => onDone(person.id),
                        });
                      }}
                    >
                      {moving && moved === person.id ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <Plus data-icon="inline-start" />
                      )}
                      Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <TextField {...text("company")} label="Company" maxLength={200} />
        <TextField {...text("jobTitle")} label="Job title" maxLength={200} />
        <TextField {...text("email")} label="Email" type="email" />
        <TextField {...text("phone")} label="Phone" maxLength={40} />
        {campaigns.length ? (
          <FormField label="Campaign">
            <Choose
              label="Campaign"
              value={value.campaignId}
              onChange={(campaignId) => set({ campaignId })}
              options={[
                { value: "", label: "No campaign" },
                ...campaigns.map((item) => ({
                  value: item.id,
                  label: item.name || "Untitled campaign",
                })),
              ]}
            />
          </FormField>
        ) : null}
        <ProfileField value={value} set={set} options={options} />
        <FormField label="Next follow up">
          <div className="flex gap-1.5">
            <DatePicker
              label="Next follow up"
              value={dueOn}
              from={options.today}
              onChange={setDueOn}
              placeholder="No date"
            />
            {dueOn ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label="No follow up date"
                onClick={() => setDueOn("")}
              >
                <X />
              </Button>
            ) : null}
          </div>
        </FormField>
      </div>
      <RichField
        label="Notes"
        doc={EMPTY_DOC}
        placeholder="What was discussed, what they shared and what they asked for"
        onChange={setNotes}
      />
      <FormEnd
        pending={pending}
        disabled={moving}
        label="Add person"
        problem={
          missing ? (
            "Add a name or a LinkedIn link."
          ) : problem ? (
            <>
              {problem.message}{" "}
              {problem.existingId ? (
                <HoverLink
                  href={`/sales/people/${problem.existingId}`}
                  className="font-semibold underline underline-offset-4"
                >
                  Open it
                </HoverLink>
              ) : null}
            </>
          ) : null
        }
        onCancel={onCancel}
      />
    </form>
  );
}

// Leads that look like the person being typed.
function useKnown(name: string, link: string) {
  const url = cleanLinkedin(link);
  const text = url ? (url.split("/").at(-1) ?? "") : name.trim();
  const [found, setFound] = useState<{ text: string; people: Person[] }>({
    text: "",
    people: [],
  });
  useEffect(() => {
    if (text.length < 3) return;
    let live = true;
    const timer = setTimeout(() => {
      searchPeople(text)
        .then(({ people }) => {
          if (live) setFound({ text, people });
        })
        .catch(() => {});
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);
  if (text.length < 3 || found.text !== text) return [];
  const same = (person: Person) =>
    url
      ? person.linkedinUrl.toLowerCase() === url.toLowerCase()
      : person.fullName.toLowerCase().includes(text.toLowerCase());
  return found.people.filter(same).slice(0, SHOWN);
}

"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";

import { savePerson, searchPeople } from "@/app/(admin)/sales/actions";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import {
  EMPTY_PERSON,
  ProfileField,
  TextField,
} from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { Alert } from "@/components/ui/alert";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DialogFooter } from "@/components/ui/dialog";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import type { Person, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";

const NEED_ONE = "Add a name or a LinkedIn link.";

export function FormEnd({
  pending,
  disabled,
  label,
  problem,
  onCancel,
}: {
  pending: boolean;
  disabled?: boolean;
  label: string;
  problem: React.ReactNode;
  onCancel: () => void;
}) {
  return (
    <>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={disabled}>
          {label}
        </SubmitButton>
      </DialogFooter>
    </>
  );
}

export function PersonForm({
  campaignId,
  options,
  onDone,
  onCancel,
}: {
  campaignId: string;
  options: SalesOptions;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<PersonInput>({
    ...EMPTY_PERSON,
    campaignId,
  });
  const [missing, setMissing] = useState(false);
  const { pending, problem, save } = useSave();
  const known = useKnown(value.linkedinUrl);
  const set = (change: Partial<PersonInput>) =>
    setValue((before) => ({ ...before, ...change }));
  const text = (key: keyof PersonInput) => ({
    id: `edit-${key}`,
    value: value[key],
    onChange: (next: string) => set({ [key]: next }),
  });

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!value.fullName.trim() && !value.linkedinUrl.trim()) {
          setMissing(true);
          return;
        }
        setMissing(false);
        save(() => savePerson(null, value), {
          notice: "Person added",
          done: onDone,
        });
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
        {known ? (
          <Alert className="animate-in fade-in-0 flex items-center justify-between gap-3 border-amber-700/25 bg-amber-50 text-amber-950 duration-200 sm:col-span-2">
            <span className="min-w-0 truncate">
              {known.fullName || "This lead"} is already in Sales
              {known.campaign ? `, in ${known.campaign}` : ""}.
            </span>
            <Button asChild variant="outline" size="sm" className="bg-white">
              <HoverLink href={`/sales/people/${known.id}`}>Open</HoverLink>
            </Button>
          </Alert>
        ) : null}
        <TextField {...text("company")} label="Company" maxLength={200} />
        <TextField {...text("jobTitle")} label="Job title" maxLength={200} />
      </div>
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="group text-muted-foreground -ml-2.5"
          >
            <ChevronRight
              data-icon="inline-start"
              className="transition-transform duration-150 group-data-[state=open]:rotate-90"
            />
            Email, phone and more
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 pt-3 sm:grid-cols-2">
          <TextField {...text("email")} label="Email" type="email" />
          <TextField {...text("phone")} label="Phone" maxLength={40} />
          <TextField {...text("location")} label="Location" maxLength={200} />
          <ProfileField value={value} set={set} options={options} />
          <div className="sm:col-span-2">
            <TextField
              {...text("background")}
              label="Background"
              maxLength={8000}
              long
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
      <FormEnd
        pending={pending}
        disabled={Boolean(known)}
        label="Add person"
        problem={
          missing ? (
            NEED_ONE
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

function useKnown(link: string) {
  const url = cleanLinkedin(link);
  const [found, setFound] = useState<{ url: string; person: Person } | null>(
    null,
  );
  useEffect(() => {
    if (!url) return;
    let live = true;
    const timer = setTimeout(() => {
      searchPeople(url.split("/").at(-1) ?? "")
        .then(({ people }) => {
          const person = people.find(
            (item) => item.linkedinUrl.toLowerCase() === url.toLowerCase(),
          );
          if (live && person) setFound({ url, person });
        })
        .catch(() => {});
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [url]);
  return found && found.url === url ? found.person : null;
}

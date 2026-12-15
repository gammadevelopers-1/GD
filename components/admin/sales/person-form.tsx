"use client";

import Link from "next/link";
import { useState } from "react";

import { savePerson } from "@/app/(admin)/sales/actions";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import {
  EMPTY_PERSON,
  personInput,
  RoleField,
  SourceFields,
  TextField,
  TimezoneField,
} from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import type { Person, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";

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
      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin-lg"
          onClick={onCancel}
          className="text-[13px]! font-medium!"
        >
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={disabled}>
          {label}
        </SubmitButton>
      </div>
    </>
  );
}

export function PersonForm({
  person,
  start,
  options,
  onDone,
  onCancel,
}: {
  person: Person | null;
  start?: Partial<PersonInput>;
  options: SalesOptions;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(() =>
    person ? personInput(person) : { ...EMPTY_PERSON, ...start },
  );
  const { pending, problem, save } = useSave();
  const set = (change: Partial<PersonInput>) =>
    setValue((before) => ({ ...before, ...change }));
  const text = (key: keyof PersonInput) => ({
    id: `edit-${key}`,
    value: value[key],
    onChange: (next: string) => set({ [key]: next }),
  });

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => savePerson(person?.id ?? null, value), {
          notice: person ? "Saved" : "Person added",
          done: onDone,
        });
      }}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <TextField {...text("fullName")} label="Name" maxLength={160} />
        <TextField {...text("company")} label="Company" maxLength={200} />
        <TextField {...text("linkedinUrl")} label="LinkedIn profile" />
        <TextField
          {...text("chatUrl")}
          label="LinkedIn chat link"
          placeholder="Optional"
        />
      </div>
      <RoleField id="edit-jobTitle" value={value} set={set} />
      <TextField
        {...text("background")}
        label="Background"
        maxLength={8000}
        long
      />
      <TextField
        {...text("reason")}
        label="Why they are coming"
        maxLength={4000}
        long
      />
      <TextField
        {...text("replySummary")}
        label="What they replied"
        maxLength={8000}
        long
      />
      <TextField
        {...text("offered")}
        label="What we offered"
        maxLength={4000}
        long
      />
      <div className="grid gap-3.5 sm:grid-cols-2">
        <TextField {...text("email")} label="Email" type="email" />
        <TextField {...text("phone")} label="Phone" maxLength={40} />
        <TextField {...text("location")} label="Location" maxLength={200} />
        <TimezoneField value={value.timezone} set={set} />
      </div>
      <SourceFields value={value} set={set} options={options} />
      <FormEnd
        pending={pending}
        label={person ? "Save" : "Add person"}
        problem={
          problem ? (
            <>
              {problem.message}{" "}
              {problem.existingId ? (
                <Link
                  href={`/sales/people/${problem.existingId}`}
                  className="font-semibold underline underline-offset-4"
                >
                  Open it
                </Link>
              ) : null}
            </>
          ) : null
        }
        onCancel={onCancel}
      />
    </form>
  );
}

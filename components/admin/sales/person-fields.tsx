"use client";

import { TimezonePicker } from "@/components/booking/timezone-picker";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROLE_KIND_LABEL, ROLE_KINDS } from "@/lib/sales/stages";
import type { Person, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

export const EMPTY_PERSON: PersonInput = {
  fullName: "",
  linkedinUrl: "",
  chatUrl: "",
  company: "",
  roleKind: "",
  jobTitle: "",
  email: "",
  phone: "",
  location: "",
  timezone: "",
  background: "",
  reason: "",
  replySummary: "",
  offered: "",
  profileId: "",
  campaignId: "",
};

export function personInput(person: Person): PersonInput {
  return {
    fullName: person.fullName,
    linkedinUrl: person.linkedinUrl,
    chatUrl: person.chatUrl ?? "",
    company: person.company,
    roleKind: person.roleKind ?? "",
    jobTitle: person.jobTitle,
    email: person.email ?? "",
    phone: person.phone ?? "",
    location: person.location,
    timezone: person.timezone ?? "",
    background: person.background,
    reason: person.reason,
    replySummary: person.replySummary,
    offered: person.offered,
    profileId: person.profileId ?? "",
    campaignId: person.campaignId ?? "",
  };
}

type Set = (change: Partial<PersonInput>) => void;

export function RoleField({
  value,
  set,
  id,
}: {
  value: PersonInput;
  set: Set;
  id: string;
}) {
  return (
    <Field label="Role">
      <div
        role="radiogroup"
        aria-label="Role"
        className="grid grid-cols-3 gap-1.5"
      >
        {ROLE_KINDS.map((kind) => {
          const active = value.roleKind === kind;
          return (
            <Button
              key={kind}
              type="button"
              variant="bare"
              size="none"
              role="radio"
              aria-checked={active}
              onClick={() => set({ roleKind: kind })}
              className={cn(
                "focus-visible:ring-gd-green/40 h-10 rounded-xl border text-[13px]! transition duration-150 focus-visible:ring-2",
                active
                  ? "border-gd-panel-dark bg-gd-panel-dark font-semibold! text-white"
                  : "border-black/[0.09] bg-white text-black/65 hover:border-black/25 hover:text-black",
              )}
            >
              {ROLE_KIND_LABEL[kind]}
            </Button>
          );
        })}
      </div>
      {value.roleKind === "other" || value.jobTitle ? (
        <Input
          id={id}
          variant="admin"
          value={value.jobTitle}
          maxLength={200}
          onChange={(event) => set({ jobTitle: event.target.value })}
          placeholder="Job title"
          aria-label="Job title"
          className="mt-1.5 h-10"
        />
      ) : null}
    </Field>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  long,
  ...props
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  long?: boolean;
} & Pick<
  React.ComponentProps<"input">,
  "placeholder" | "type" | "maxLength" | "autoFocus" | "required" | "inputMode"
>) {
  return (
    <Field label={label} htmlFor={id}>
      {long ? (
        <Textarea
          id={id}
          variant="admin"
          value={value}
          maxLength={props.maxLength}
          placeholder={props.placeholder}
          autoFocus={props.autoFocus}
          onChange={(event) => onChange(event.target.value)}
          className="field-sizing-content max-h-72 min-h-20 leading-6"
        />
      ) : (
        <Input
          id={id}
          variant="admin"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10"
          {...props}
        />
      )}
    </Field>
  );
}

export function TimezoneField({ value, set }: { value: string; set: Set }) {
  return (
    <Field label="Their time zone">
      {value ? (
        <TimezonePicker
          value={value}
          onChange={(timezone) => set({ timezone })}
          className="h-10 w-full rounded-xl"
        />
      ) : (
        <Button
          type="button"
          variant="admin-secondary"
          size="admin-lg"
          onClick={() => set({ timezone: "Europe/London" })}
          className="w-full justify-start px-3 font-normal"
        >
          Set time zone
        </Button>
      )}
    </Field>
  );
}

export function ProfileField({
  value,
  set,
  options,
}: {
  value: Pick<PersonInput, "profileId">;
  set: Set;
  options: SalesOptions;
}) {
  return (
    <Field label="Our LinkedIn profile">
      <FormSelect
        ariaLabel="Our LinkedIn profile"
        value={value.profileId}
        onValueChange={(profileId) => set({ profileId })}
        triggerClassName="h-10! w-full rounded-xl bg-white"
        options={[
          { value: "", label: "Not set" },
          ...options.profiles
            .filter((item) => !item.archived || item.id === value.profileId)
            .map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
    </Field>
  );
}

export function SourceFields({
  value,
  set,
  options,
}: {
  value: Pick<PersonInput, "profileId" | "campaignId">;
  set: Set;
  options: SalesOptions;
}) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-2">
      <Field label="Our LinkedIn profile">
        <FormSelect
          ariaLabel="Our LinkedIn profile"
          value={value.profileId}
          onValueChange={(profileId) => set({ profileId })}
          triggerClassName="h-10! w-full rounded-xl bg-white"
          options={[
            { value: "", label: "Not set" },
            ...options.profiles
              .filter((item) => !item.archived || item.id === value.profileId)
              .map((item) => ({ value: item.id, label: item.name })),
          ]}
        />
      </Field>
      <Field label="Campaign">
        <FormSelect
          ariaLabel="Campaign"
          value={value.campaignId}
          onValueChange={(campaignId) => set({ campaignId })}
          triggerClassName="h-10! w-full rounded-xl bg-white"
          options={[
            { value: "", label: "Not set" },
            ...options.campaigns
              .filter((item) => !item.archived || item.id === value.campaignId)
              .map((item) => ({ value: item.id, label: item.name })),
          ]}
        />
      </Field>
    </div>
  );
}

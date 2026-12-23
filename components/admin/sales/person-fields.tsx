"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Choose, FormField } from "@/components/admin/sales/controls";
import type { Campaign, Person, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";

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
  companyLinkedinUrl: "",
  companyWebsite: "",
  callPrep: "",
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
    companyLinkedinUrl: person.companyLinkedinUrl ?? "",
    companyWebsite: person.companyWebsite ?? "",
    callPrep: person.callPrep ?? "",
    profileId: person.profileId ?? "",
    campaignId: person.campaignId ?? "",
  };
}

type Set = (change: Partial<PersonInput>) => void;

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
    <FormField label={label} htmlFor={id}>
      {long ? (
        <Textarea
          id={id}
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
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 md:h-8"
          {...props}
        />
      )}
    </FormField>
  );
}

export const newestCampaign = (campaigns: Campaign[]) =>
  campaigns.filter((item) => !item.archived).at(-1)?.id ?? "";

export function CampaignField({
  value,
  set,
  campaigns,
}: {
  value: Pick<PersonInput, "campaignId">;
  set: Set;
  campaigns: Campaign[];
}) {
  const shown = campaigns.filter(
    (item) => !item.archived || item.id === value.campaignId,
  );
  if (!shown.length) return null;
  return (
    <FormField label="Campaign">
      <Choose
        label="Campaign"
        value={value.campaignId}
        onChange={(campaignId) => set({ campaignId })}
        options={[
          ...(value.campaignId ? [] : [{ value: "", label: "No campaign" }]),
          ...shown.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
    </FormField>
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
    <FormField label="Our LinkedIn profile">
      <Choose
        label="Our LinkedIn profile"
        value={value.profileId}
        onChange={(profileId) => set({ profileId })}
        options={[
          { value: "", label: "Not set" },
          ...options.profiles
            .filter((item) => !item.archived || item.id === value.profileId)
            .map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
    </FormField>
  );
}

"use client";

import { FormSelect } from "@/components/common/form-select";
import { EmailInput } from "@/components/ui/email-input";
import { Input } from "@/components/ui/input";
import { INPUT } from "@/lib/admin-ui";
import {
  JOB_TITLE_MAX,
  NAME_MAX,
  ROLE_LABELS,
  TEAM_ROLES,
  type TeamField,
  type TeamFieldErrors,
  type TeamFormValues,
  type TeamRole,
} from "@/lib/team/records";
import { cn } from "@/lib/utils";

export function MemberFields({
  values,
  errors,
  onChange,
  inside = false,
  lockEmail = false,
  lockRole = false,
}: {
  values: TeamFormValues;
  errors: TeamFieldErrors;
  onChange: (name: TeamField, value: string) => void;
  inside?: boolean;
  lockEmail?: boolean;
  lockRole?: boolean;
}) {
  const field = (name: TeamField, label: string) => ({
    name,
    value: values[name],
    "aria-label": label,
    placeholder: inside ? label : undefined,
    "aria-invalid": Boolean(errors[name]),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange(name, event.target.value),
  });
  const roles: readonly TeamRole[] =
    values.role === "finance" || values.role === "owner"
      ? [...TEAM_ROLES, values.role]
      : TEAM_ROLES;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="First name" inside={inside} error={errors.firstName}>
        <Input
          variant="admin"
          maxLength={NAME_MAX}
          className="h-10 md:h-8"
          {...field("firstName", "First name")}
        />
      </Field>
      <Field label="Last name" inside={inside} error={errors.lastName}>
        <Input
          variant="admin"
          maxLength={NAME_MAX}
          className="h-10 md:h-8"
          {...field("lastName", "Last name")}
        />
      </Field>
      <Field label="Email" inside={inside} error={errors.email}>
        <EmailInput
          variant="admin"
          readOnly={lockEmail}
          className={cn("h-10 md:h-8", lockEmail && "bg-black/[0.03]")}
          {...field("email", "Email")}
        />
      </Field>
      <Field label="Role" inside={inside} error={errors.role}>
        {lockRole ? (
          <Input
            variant="admin"
            readOnly
            value={ROLE_LABELS[values.role as keyof typeof ROLE_LABELS]}
            className="h-10 bg-black/[0.03] md:h-8"
          />
        ) : (
          <FormSelect
            ariaLabel="Role"
            value={values.role}
            onValueChange={(role) => onChange("role", role)}
            triggerClassName={cn(INPUT, "h-10! md:h-8!")}
            options={roles.map((role) => ({
              value: role,
              label: ROLE_LABELS[role],
            }))}
          />
        )}
      </Field>
      {values.role === "owner" ? null : (
        <Field label="Job title" inside={inside} error={errors.jobTitle}>
          <Input
            variant="admin"
            maxLength={JOB_TITLE_MAX}
            autoComplete="off"
            className="h-10 md:h-8"
            {...field("jobTitle", "Job title")}
          />
        </Field>
      )}
    </div>
  );
}

function Field({
  label,
  inside,
  error,
  children,
}: {
  label: string;
  inside: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      {inside ? null : <span className="text-[13px] font-medium">{label}</span>}
      {children}
      {error ? (
        <span className="text-destructive block text-[13px]">{error}</span>
      ) : null}
    </label>
  );
}

"use client";

import { useState, useTransition } from "react";
import { updateTeamMember } from "@/app/(admin)/team/actions";
import { SaveBar } from "@/components/admin/save-bar";
import { AccessPicker } from "@/components/admin/team/access-picker";
import { MemberFields } from "@/components/admin/team/member-fields";
import { toast } from "@/components/ui/sonner";
import type { TeamPerson } from "@/data/team";
import { PANEL } from "@/lib/admin-ui";
import {
  TEAM_FIELDS,
  teamForm,
  validateTeamRecord,
  type TeamFieldErrors,
} from "@/lib/team/records";
import { GIVEN_TABS } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

export function PersonEditor({
  person,
  isSelf,
}: {
  person: TeamPerson;
  isSelf: boolean;
}) {
  const saved = {
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email ?? "",
    role: person.role as string,
  };
  const [values, setValues] = useState(saved);
  const [access, setAccess] = useState(person.tabs);
  const [errors, setErrors] = useState<TeamFieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const changed =
    TEAM_FIELDS.some((name) => values[name].trim() !== saved[name]) ||
    GIVEN_TABS.some(({ key }) => access[key] !== person.tabs[key]);

  const save = () => {
    const found = validateTeamRecord(values).errors;
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    start(async () => {
      const result = await updateTeamMember(
        person.id,
        teamForm(values, access),
      );
      setErrors(result.fieldErrors);
      if (result.status === "success") toast.success(result.message);
      else setProblem(result.message);
    });
  };

  return (
    <div>
      <form
        className={cn(PANEL, "p-5")}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (changed && !saving) save();
        }}
      >
        <MemberFields
          values={values}
          errors={errors}
          onChange={(name, value) => {
            setValues({ ...values, [name]: value });
            setErrors({ ...errors, [name]: undefined });
          }}
          lockEmail
          lockRole={isSelf}
        />
        <button type="submit" hidden />
      </form>

      {values.role === "owner" ? null : (
        <section className={cn(PANEL, "mt-5 p-5")}>
          <h2 className="mb-3 text-sm font-semibold">
            What {person.firstName} can open
          </h2>
          <AccessPicker access={access} onChange={setAccess} />
        </section>
      )}

      <SaveBar
        show={changed}
        saving={saving}
        error={problem}
        onSave={save}
        onReset={() => {
          setValues(saved);
          setAccess(person.tabs);
          setErrors({});
          setProblem(null);
        }}
      />
    </div>
  );
}

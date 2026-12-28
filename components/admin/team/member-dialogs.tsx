"use client";

import { useState, useTransition } from "react";

import { saveTeamAccess, updateTeamMember } from "@/app/(admin)/team/actions";
import { Modal } from "@/components/admin/projects/modal";
import { ModalFooter } from "@/components/admin/projects/modal-footer";
import { AccessPicker } from "@/components/admin/team/access-picker";
import { MemberFields } from "@/components/admin/team/member-fields";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { TeamMember } from "@/data/team";
import {
  teamForm,
  validateTeamRecord,
  type TeamFieldErrors,
  type TeamRole,
} from "@/lib/team/records";
import { ADMIN_START, readTabAccess } from "@/lib/team/tabs";

const LOST = "Not saved. Check your internet.";

// Both are mounted while they are open, so they always start from what is saved.
export function EditMember({
  member,
  isSelf,
  onClose,
}: {
  member: TeamMember;
  isSelf: boolean;
  onClose: () => void;
}) {
  const [values, setValues] = useState({
    firstName: member.firstName,
    lastName: member.lastName,
    email: member.email ?? "",
    role: member.role as string,
    jobTitle: member.jobTitle ?? "",
  });
  const [errors, setErrors] = useState<TeamFieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();

  const save = () => {
    const found = validateTeamRecord(values).errors;
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    const role = values.role as TeamRole;
    // A new Admin starts with everything on. Any other new role keeps the tabs it can have.
    const access =
      role === member.role
        ? member.tabs
        : role === "admin"
          ? ADMIN_START
          : readTabAccess(role, member.tabs);
    start(async () => {
      const result = await updateTeamMember(
        member.id,
        teamForm(values, access),
      ).catch(() => null);
      if (result?.status === "success") {
        toast.success(result.message);
        return onClose();
      }
      setErrors(result?.fieldErrors ?? {});
      setProblem(result?.message ?? LOST);
    });
  };

  return (
    <Modal open onClose={onClose} title={`Edit ${member.fullName}`}>
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) save();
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
        <Actions saving={saving} problem={problem} onClose={onClose} />
      </form>
    </Modal>
  );
}

export function AccessMember({
  member,
  onClose,
}: {
  member: TeamMember;
  onClose: () => void;
}) {
  const [access, setAccess] = useState(member.tabs);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();

  return (
    <Modal open onClose={onClose} title={`What ${member.fullName} can open`}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (saving) return;
          start(async () => {
            const result = await saveTeamAccess(member.id, access).catch(
              () => null,
            );
            if (result?.status === "success") {
              toast.success(result.message);
              return onClose();
            }
            setProblem(result?.message ?? LOST);
          });
        }}
      >
        <AccessPicker role={member.role} access={access} onChange={setAccess} />
        <Actions saving={saving} problem={problem} onClose={onClose} />
      </form>
    </Modal>
  );
}

function Actions({
  saving,
  problem,
  onClose,
}: {
  saving: boolean;
  problem: string | null;
  onClose: () => void;
}) {
  return (
    <ModalFooter>
      {problem ? (
        <p role="alert" className="text-destructive mr-auto text-[13px]">
          {problem}
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        onClick={onClose}
        className="h-10 md:h-8"
      >
        Cancel
      </Button>
      <Button type="submit" disabled={saving} className="h-10 md:h-8">
        {saving ? <Spinner data-icon="inline-start" /> : null}
        Save
      </Button>
    </ModalFooter>
  );
}

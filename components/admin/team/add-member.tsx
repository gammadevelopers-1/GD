"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import {
  createTeamMember,
  type CreateTeamState,
} from "@/app/(admin)/team/actions";
import { Modal } from "@/components/admin/projects/modal";
import { ModalFooter } from "@/components/admin/projects/modal-footer";
import { AccessPicker } from "@/components/admin/team/access-picker";
import { InviteComposer } from "@/components/admin/team/invite-composer";
import { MemberFields } from "@/components/admin/team/member-fields";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  teamForm,
  validateTeamRecord,
  type TeamFieldErrors,
  type TeamFormValues,
  type TeamRole,
} from "@/lib/team/records";
import { ADMIN_START, type TabAccess } from "@/lib/team/tabs";

const EMPTY: TeamFormValues = {
  firstName: "",
  lastName: "",
  email: "",
  role: "user",
  jobTitle: "",
};

export function AddMember() {
  const [step, setStep] = useState<"form" | "access" | "invite" | null>(null);
  const [values, setValues] = useState(EMPTY);
  const [access, setAccess] = useState<TabAccess>({});
  const [errors, setErrors] = useState<TeamFieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<CreateTeamState["draft"]>();
  const [pending, start] = useTransition();
  const close = () => setStep(null);

  const create = () =>
    start(async () => {
      const result = await createTeamMember(teamForm(values, access));
      if (result.draft) {
        setDraft(result.draft);
        setStep("invite");
        return;
      }
      setErrors(result.fieldErrors);
      setProblem(result.message);
      if (Object.keys(result.fieldErrors).length) setStep("form");
    });

  const next = () => {
    const found = validateTeamRecord(values).errors;
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setStep("access");
  };

  const alert = problem ? (
    <p role="alert" className="text-destructive text-[13px]">
      {problem}
    </p>
  ) : null;

  return (
    <>
      <Button
        type="button"
        variant="admin-cta"
        size="none"
        data-button-fill
        className="h-10 md:h-8"
        onClick={() => {
          setValues(EMPTY);
          setAccess({});
          setErrors({});
          setProblem(null);
          setStep("form");
        }}
      >
        <Plus className="size-4" />
        <span className="button-fill-fx__label">Add team member</span>
      </Button>

      <Modal open={step === "form"} onClose={close} title="Add team member">
        <form
          className="space-y-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) next();
          }}
        >
          <MemberFields
            inside
            values={values}
            errors={errors}
            onChange={(name, value) => {
              setValues({ ...values, [name]: value });
              setErrors({ ...errors, [name]: undefined });
              if (name === "role")
                setAccess(value === "admin" ? ADMIN_START : {});
            }}
          />
          {alert}
          <div className="flex justify-end">
            <Button type="submit" disabled={pending} className="h-10 md:h-8">
              {pending ? <Spinner data-icon="inline-start" /> : null}
              Next
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={step === "access"}
        onClose={close}
        title={`What can ${values.firstName} open?`}
      >
        <div className="space-y-5">
          <AccessPicker
            role={values.role as TeamRole}
            access={access}
            onChange={setAccess}
          />
          <ModalFooter>
            {alert}
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setStep("form")}
              className="ml-auto h-10 md:h-8"
            >
              Back
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={create}
              className="h-10 md:h-8"
            >
              {pending ? <Spinner data-icon="inline-start" /> : null}
              Create account
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      <Modal
        open={step === "invite"}
        onClose={close}
        size="lg"
        title={`Invite ${draft?.fullName ?? ""}`}
      >
        {draft ? <InviteComposer draft={draft} onDone={close} /> : null}
      </Modal>
    </>
  );
}

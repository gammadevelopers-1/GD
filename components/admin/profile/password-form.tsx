"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import {
  changeMyPassword,
  emailMyPasswordLink,
} from "@/app/(admin)/settings/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { INPUT } from "@/lib/admin-ui";
import { IDLE_FORM } from "@/lib/projects/form-state";
import { PASSWORD_MIN } from "@/lib/team/records";
import { cn } from "@/lib/utils";

const FIELDS = [
  {
    name: "current",
    label: "Current password",
    complete: "current-password",
  },
  { name: "password", label: "New password", complete: "new-password" },
  {
    name: "confirmation",
    label: "New password again",
    complete: "new-password",
  },
] as const;

export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const [state, action, pending] = useActionState(changeMyPassword, IDLE_FORM);
  const [mailing, startMailing] = useTransition();
  const [typed, setTyped] = useState({
    current: "",
    password: "",
    confirmation: "",
  });
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === "success")
      setTyped({ current: "", password: "", confirmation: "" });
  }

  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const missing = PASSWORD_MIN - typed.password.length;
  const hints: Partial<Record<string, string>> = {
    password:
      typed.password && missing > 0
        ? `${missing} more character${missing === 1 ? "" : "s"} needed.`
        : undefined,
    confirmation:
      typed.confirmation && typed.confirmation !== typed.password
        ? "The two new passwords are not the same."
        : undefined,
  };
  const ready =
    typed.current && missing <= 0 && typed.confirmation === typed.password;

  return (
    <form action={action} className="space-y-4">
      {FIELDS.map((field) => (
        <div key={field.name} className="space-y-1.5">
          <Label htmlFor={`password-${field.name}`} className="text-[13px]">
            {field.label}
          </Label>
          <PasswordInput
            id={`password-${field.name}`}
            name={field.name}
            autoComplete={field.complete}
            placeholder={
              field.name === "password"
                ? `At least ${PASSWORD_MIN} characters`
                : undefined
            }
            value={typed[field.name]}
            onChange={(event) =>
              setTyped({ ...typed, [field.name]: event.target.value })
            }
            className={cn(INPUT, "h-10 md:h-8")}
            required
          />
          {hints[field.name] ? (
            <p className="text-destructive text-[13px]">{hints[field.name]}</p>
          ) : null}
        </div>
      ))}

      {state.status === "error" ? (
        <p role="alert" className="text-destructive text-[13px]">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          disabled={pending || !ready}
          className="h-10 md:h-8"
        >
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Change password
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={mailing}
          onClick={() =>
            startMailing(async () => {
              const result = await emailMyPasswordLink();
              if (result.status === "success") toast.success(result.message);
              else toast.error(result.message);
            })
          }
          className="h-10 md:h-8"
        >
          {mailing ? <Spinner data-icon="inline-start" /> : null}
          Forgot it? Email me a link
        </Button>
      </div>
    </form>
  );
}

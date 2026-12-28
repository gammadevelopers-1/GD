"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import {
  changeMyEmail,
  saveMyAvatar,
  saveMyName,
} from "@/app/(admin)/profile/actions";
import { PasswordForm } from "@/components/admin/profile/password-form";
import { ProfileHeader } from "@/components/admin/profile/profile-header";
import { SaveBar } from "@/components/admin/save-bar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmailInput } from "@/components/ui/email-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { MyProfile } from "@/data/profile";
import { INPUT, PANEL } from "@/lib/admin-ui";
import { IDLE_FORM } from "@/lib/projects/form-state";
import { NAME_MAX } from "@/lib/team/records";
import { cn } from "@/lib/utils";

export function ProfileEditor({ profile }: { profile: MyProfile }) {
  const [first, setFirst] = useState(profile.firstName);
  const [last, setLast] = useState(profile.lastName);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [open, setOpen] = useState<"email" | "password" | null>(null);
  const changed =
    first.trim() !== profile.firstName || last.trim() !== profile.lastName;

  const save = () =>
    startSaving(async () => {
      const result = await saveMyName(first, last);
      if (result.status === "success") {
        setProblem(null);
        toast.success(result.message);
      } else setProblem(result.message);
    });

  return (
    <>
      <ProfileHeader profile={profile} save={saveMyAvatar} />

      <form
        className={cn(PANEL, "grid gap-4 p-5 sm:grid-cols-2")}
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) save();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="first-name" className="text-[13px]">
            First name
          </Label>
          <Input
            variant="admin"
            id="first-name"
            autoComplete="given-name"
            maxLength={NAME_MAX}
            value={first}
            onChange={(event) => setFirst(event.target.value)}
            className="h-10 md:h-8"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="last-name" className="text-[13px]">
            Last name
          </Label>
          <Input
            variant="admin"
            id="last-name"
            autoComplete="family-name"
            maxLength={NAME_MAX}
            value={last}
            onChange={(event) => setLast(event.target.value)}
            className="h-10 md:h-8"
          />
        </div>
        <button type="submit" hidden />
      </form>

      <div className={cn(PANEL, "mt-4 divide-y divide-black/[0.07] px-5")}>
        <Line label="Email" value={profile.email}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen("email")}
            className="h-10 md:h-8"
          >
            Change email
          </Button>
        </Line>
        <Line label="Password" value="••••••••••••">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen("password")}
            className="h-10 md:h-8"
          >
            Change password
          </Button>
        </Line>
      </div>

      <SaveBar
        show={changed}
        saving={saving}
        error={problem}
        onSave={save}
        onReset={() => {
          setFirst(profile.firstName);
          setLast(profile.lastName);
          setProblem(null);
        }}
      />

      <Dialog open={open !== null} onOpenChange={() => setOpen(null)}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {open === "password" ? "Change password" : "Change email"}
            </DialogTitle>
          </DialogHeader>
          {open === "password" ? (
            <PasswordForm onDone={() => setOpen(null)} />
          ) : (
            <EmailForm onDone={() => setOpen(null)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Line({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="text-[13px] font-medium">{label}</p>
        <p className="text-muted-foreground mt-0.5 text-sm break-all">
          {value}
        </p>
      </div>
      {children}
    </div>
  );
}

function EmailForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(changeMyEmail, IDLE_FORM);
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="new-email" className="text-[13px]">
          New email
        </Label>
        <EmailInput
          variant="admin"
          id="new-email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="h-10 md:h-8"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email-password" className="text-[13px]">
          Your password
        </Label>
        <PasswordInput
          id="email-password"
          name="current"
          autoComplete="current-password"
          required
          className={cn(INPUT, "h-10 md:h-8")}
        />
      </div>
      {state.status === "error" ? (
        <p role="alert" className="text-destructive text-[13px]">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="h-10 md:h-8">
        {pending ? <Spinner data-icon="inline-start" /> : null}
        Change email
      </Button>
    </form>
  );
}

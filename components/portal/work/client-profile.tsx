"use client";

import { useState, useTransition } from "react";

import {
  saveClientName,
  saveClientPhoto,
} from "@/app/(portal)/portal/project/actions";
import { PasswordForm } from "@/components/admin/profile/password-form";
import { Line } from "@/components/admin/profile/profile-editor";
import { ProfileHeader } from "@/components/admin/profile/profile-header";
import { SaveBar } from "@/components/admin/save-bar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import type { ClientViewer } from "@/data/portal";
import { PANEL } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function ClientProfile({ viewer }: { viewer: ClientViewer }) {
  const [name, setName] = useState(viewer.fullName);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [open, setOpen] = useState(false);
  const changed = name.trim() !== viewer.fullName;

  const save = () =>
    start(async () => {
      const result = await saveClientName(name);
      if (result.status === "success") {
        setProblem(null);
        toast.success(result.message);
      } else setProblem(result.message);
    });

  return (
    <>
      <ProfileHeader
        profile={{
          firstName: viewer.fullName,
          lastName: "",
          avatarUrl: viewer.photo,
          initials: viewer.initials,
        }}
        save={saveClientPhoto}
      />

      <form
        className={cn(PANEL, "p-5")}
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) save();
        }}
      >
        <div className="space-y-1.5 sm:max-w-sm">
          <Label htmlFor="client-name" className="text-[13px]">
            Name
          </Label>
          <Input
            variant="admin"
            id="client-name"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-10 md:h-8"
          />
        </div>
      </form>

      <div className={cn(PANEL, "mt-4 divide-y divide-black/[0.07] px-5")}>
        <Line label="Email" value={viewer.email} />
        <Line label="Password" value="••••••••••••">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(true)}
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
          setName(viewer.fullName);
          setProblem(null);
        }}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
          </DialogHeader>
          <PasswordForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

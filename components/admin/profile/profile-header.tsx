"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { MyProfile } from "@/data/profile";
import { IDLE_FORM, type SimpleFormState } from "@/lib/projects/form-state";
import { cn } from "@/lib/utils";

export function ProfileHeader({
  profile,
  save,
}: {
  profile: Omit<MyProfile, "email">;
  save: (state: SimpleFormState, form: FormData) => Promise<SimpleFormState>;
}) {
  const [state, action, pending] = useActionState(save, IDLE_FORM);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    setPreview(null);
  }
  const shown = preview ?? profile.avatarUrl;
  const pick = () => picker.current?.click();

  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <header className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
      <form ref={form} action={action} className="contents">
        <input
          ref={picker}
          type="file"
          name="avatar"
          accept="image/png,image/jpeg,image/webp"
          tabIndex={-1}
          aria-hidden
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setPreview(URL.createObjectURL(file));
            form.current?.requestSubmit();
          }}
        />
      </form>

      <Button
        variant="bare"
        size="none"
        type="button"
        disabled={pending}
        onClick={pick}
        aria-label="Change picture"
        className="group/pick focus-visible:ring-gd-green/60 relative shrink-0 rounded-full focus-visible:ring-2 focus-visible:outline-none"
      >
        <Avatar className="size-28 rounded-full">
          {shown ? <AvatarImage src={shown} alt="" /> : null}
          <AvatarFallback className="bg-brand text-gd-ink text-3xl font-semibold">
            {profile.initials}
          </AvatarFallback>
        </Avatar>
        <span
          className={cn(
            "absolute inset-0 grid place-items-center rounded-full bg-[#0f1512]/50 text-[#ffffff] transition-opacity duration-200",
            pending
              ? "opacity-100"
              : "opacity-0 group-hover/pick:opacity-100 group-focus-visible/pick:opacity-100",
          )}
        >
          {pending ? (
            <Spinner className="size-6" />
          ) : (
            <Camera className="size-6" />
          )}
        </span>
      </Button>

      <div className="min-w-0">
        <p className="truncate text-xl leading-7 font-semibold tracking-[-0.02em]">
          {[profile.firstName, profile.lastName].filter(Boolean).join(" ")}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={pick}
          className="mt-2.5 h-10 md:h-8"
        >
          <Camera data-icon="inline-start" />
          {profile.avatarUrl ? "Change picture" : "Add a picture"}
        </Button>
        {state.status === "error" ? (
          <p role="alert" className="text-destructive mt-2 text-[13px]">
            {state.message}
          </p>
        ) : null}
      </div>
    </header>
  );
}

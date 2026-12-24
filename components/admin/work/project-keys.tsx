"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  deleteSecret,
  deleteTaskKey,
  revealSecret,
  saveSecret,
  saveTaskKey,
} from "@/app/(admin)/tasks/actions";
import { WriteOnly } from "@/components/admin/can-change";
import { Field } from "@/components/admin/work/fields";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BUTTON_DANGER,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  ICON_BUTTON,
  ICON_BUTTON_DANGER,
  INPUT,
} from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import type { ResourceHome } from "@/lib/work/resources";

type Secret = {
  id: string;
  key: string;
  updatedAt: string;
  updatedBy: string | null;
};

const saveKey = (
  scope: ResourceHome,
  id: string | null,
  key: string,
  value: string | null,
) =>
  scope.kind === "project"
    ? saveSecret(scope.id, id, key, value)
    : saveTaskKey(scope.id, id, key, value);

const deleteKey = (scope: ResourceHome, id: string) =>
  scope.kind === "project"
    ? deleteSecret(scope.id, id)
    : deleteTaskKey(scope.id, id);

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function KeyList({
  scope,
  secrets,
  adding,
  onAdding,
}: {
  scope: ResourceHome;
  secrets: Secret[];
  adding: boolean;
  onAdding: (adding: boolean) => void;
}) {
  return (
    <>
      {secrets.length ? (
        <ul>
          {secrets.map((secret) => (
            <SecretRow key={secret.id} scope={scope} secret={secret} />
          ))}
        </ul>
      ) : null}

      {adding ? (
        <SecretForm scope={scope} onDone={() => onAdding(false)} />
      ) : null}
    </>
  );
}

function SecretRow({ scope, secret }: { scope: ResourceHome; secret: Secret }) {
  const router = useRouter();
  const [value, setValue] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  async function load() {
    if (value !== null) return value;
    const result = await revealSecret(secret.id);
    if (!result.ok) {
      toast.error(result.error);
      return null;
    }
    setValue(result.data.value);
    return result.data.value;
  }

  function toggle() {
    if (shown) {
      setShown(false);
      return;
    }
    startTransition(async () => {
      if ((await load()) !== null) setShown(true);
    });
  }

  function copy() {
    startTransition(async () => {
      const loaded = await load();
      if (loaded === null) return;
      try {
        await navigator.clipboard.writeText(loaded);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        toast.error("Copy was blocked by the browser.");
      }
    });
  }

  function edit() {
    startTransition(async () => {
      if ((await load()) !== null) setEditing(true);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteKey(scope, secret.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${secret.key} deleted`);
      setConfirming(false);
      router.refresh();
    });
  }

  if (editing) {
    return (
      <li className="border-b border-black/[0.05] last:border-0">
        <SecretForm
          scope={scope}
          secret={secret}
          initialValue={value ?? ""}
          onDone={(newValue) => {
            if (newValue !== undefined) setValue(newValue);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li
      className={cn(
        "group grid gap-2 border-b border-black/[0.05] py-2.5 last:border-0 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-start sm:gap-4",
      )}
    >
      <div className="min-w-0">
        <p className="text-foreground truncate font-mono text-[13px] font-medium">
          {secret.key}
        </p>
        <p className="mt-0.5 text-[11px] text-black/55">
          {secret.updatedBy ? `${secret.updatedBy} · ` : ""}
          {when.format(new Date(secret.updatedAt))}
        </p>
      </div>

      <div className="min-w-0">
        {shown && value !== null ? (
          <pre className="text-foreground max-h-48 overflow-auto rounded-lg bg-black/[0.035] px-2.5 py-1.5 font-mono text-[12.5px] break-all whitespace-pre-wrap">
            {value || " "}
          </pre>
        ) : (
          <p className="px-0.5 pt-1 font-mono text-[13px] tracking-[0.2em] text-black/55 select-none">
            ••••••••••••
          </p>
        )}
      </div>

      <div className="flex items-center gap-0.5 sm:justify-end">
        <button
          type="button"
          className={ICON_BUTTON}
          title={shown ? "Hide" : "Show"}
          aria-label={shown ? `Hide ${secret.key}` : `Show ${secret.key}`}
          disabled={pending}
          onClick={toggle}
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
        <button
          type="button"
          className={ICON_BUTTON}
          title="Copy value"
          aria-label={`Copy ${secret.key}`}
          disabled={pending}
          onClick={copy}
        >
          {copied ? (
            <Check className="size-4 text-green-700" />
          ) : (
            <Copy className="size-4" />
          )}
        </button>
        <WriteOnly>
          <button
            type="button"
            className={ICON_BUTTON}
            title="Edit"
            aria-label={`Edit ${secret.key}`}
            disabled={pending}
            onClick={edit}
          >
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            className={ICON_BUTTON_DANGER}
            title="Delete"
            aria-label={`Delete ${secret.key}`}
            disabled={pending}
            onClick={() => setConfirming(true)}
          >
            <Trash2 className="size-4" />
          </button>
        </WriteOnly>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {secret.key}?</DialogTitle>
            <DialogDescription>
              The value is removed for good. Make sure it is saved somewhere
              else if you still need it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className={cn(BUTTON_DANGER, "h-10 px-4 text-sm md:h-8")}
              disabled={pending}
              onClick={remove}
            >
              Delete
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

function SecretForm({
  scope,
  secret,
  initialValue = "",
  onDone,
}: {
  scope: ResourceHome;
  secret?: Secret;
  initialValue?: string;
  onDone: (newValue?: string) => void;
}) {
  const router = useRouter();
  const [key, setKey] = useState(secret?.key ?? "");
  const [value, setValue] = useState(initialValue);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await saveKey(scope, secret?.id ?? null, key, value);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(secret ? "Saved" : `${key.trim()} added`);
      router.refresh();
      if (secret) onDone(value);
      else {
        setKey("");
        setValue("");
        onDone();
      }
    });
  }

  return (
    <form
      className={cn(
        "my-2 grid gap-3 rounded-xl bg-white p-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        if (key.trim()) save();
      }}
    >
      <Field label="Key" htmlFor={`key-${secret?.id ?? "new"}`}>
        <input
          id={`key-${secret?.id ?? "new"}`}
          autoFocus={!secret}
          className={cn(INPUT, "h-10 font-mono md:h-8")}
          placeholder="DATABASE_URL"
          value={key}
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setKey(event.target.value)}
        />
      </Field>
      <Field label="Value" htmlFor={`value-${secret?.id ?? "new"}`}>
        <textarea
          id={`value-${secret?.id ?? "new"}`}
          autoFocus={Boolean(secret)}
          className={cn(
            INPUT,
            "min-h-10 resize-y py-2 font-mono text-[13px] leading-5",
          )}
          rows={Math.min(8, Math.max(1, value.split("\n").length))}
          placeholder="The value"
          value={value}
          maxLength={20000}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button
          type="button"
          className={cn(BUTTON_SECONDARY, "h-9 md:h-8")}
          onClick={() => onDone()}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={cn(BUTTON_PRIMARY, "h-9 md:h-8")}
          disabled={pending || !key.trim()}
        >
          {pending ? "Saving…" : secret ? "Save" : "Add"}
        </button>
      </div>
    </form>
  );
}

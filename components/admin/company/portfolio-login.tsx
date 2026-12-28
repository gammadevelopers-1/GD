"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";

import { readPortfolioLogin } from "@/app/(admin)/portfolio/actions";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { DemoLogin } from "@/lib/company/files";
import { cn } from "@/lib/utils";

// The login is fetched when it is opened, and forgotten when it closes.
export function LoginButton({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  const [login, setLogin] = useState<DemoLogin | null>(null);
  const [busy, start] = useTransition();

  const toggle = (open: boolean) => {
    if (!open) return setLogin(null);
    start(async () => {
      const result = await readPortfolioLogin(id).catch(() => null);
      if (result?.ok) setLogin(result.data.login);
      else toast.error(result?.error ?? "The login did not open. Try again.");
    });
  };

  return (
    <Popover open={login !== null} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          aria-label={`Demo login of ${name}`}
          className={cn("h-10 md:h-8", className)}
        >
          {busy ? <Spinner /> : <KeyRound />}
          Login
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="grid w-80 max-w-[calc(100vw-1.5rem)] gap-3 p-3"
      >
        {login?.email ? <Line label="Email" value={login.email} /> : null}
        {login?.password ? (
          <Line label="Password" value={login.password} secret />
        ) : null}
        {login?.more ? <Line label="More" value={login.more} secret /> : null}
      </PopoverContent>
    </Popover>
  );
}

function Line({
  label,
  value,
  secret = false,
}: {
  label: string;
  value: string;
  secret?: boolean;
}) {
  const [shown, setShown] = useState(!secret);
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => toast.error("Copy was blocked by the browser."));

  return (
    <div className="flex items-end gap-1.5">
      <div className="min-w-0 flex-1">
        <span className="text-muted-foreground block text-xs">{label}</span>
        <pre className="font-mono text-[13px] leading-8 break-all whitespace-pre-wrap select-text">
          {shown ? value : "••••••••••"}
        </pre>
      </div>
      {secret ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setShown(!shown)}
          className="size-10 md:size-8"
        >
          {shown ? <EyeOff /> : <Eye />}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={copy}
        className="size-10 md:size-8"
      >
        {copied ? <Check className="text-gd-green-ink" /> : <Copy />}
      </Button>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { PenLine } from "lucide-react";

import { startRevision } from "@/app/(admin)/tasks/projects/[id]/contracts/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";

export function StartRevision({
  contractId,
  label,
  main,
}: {
  contractId: string;
  label: string;
  main: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Button
      type="button"
      variant={main ? "admin-cta" : "outline"}
      size={main ? "admin-lg" : "default"}
      className={main ? undefined : "h-10 md:h-8"}
      disabled={busy}
      onClick={() =>
        start(async () => {
          const made = await startRevision(contractId).catch(() => null);
          if (made?.ok) router.refresh();
          else toast.error(made?.error ?? "That did not work. Try again.");
        })
      }
    >
      {busy ? <Spinner /> : <PenLine />}
      Write {label}
    </Button>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { linkPerson } from "@/app/(admin)/tasks/actions";
import { SELECT, SelectShell } from "@/components/admin/work/fields";
import { PersonName } from "@/components/admin/work/pickers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Account, WorkPerson } from "@/lib/work/tasks";

export function PeopleAccounts({
  people,
  accounts,
}: {
  people: WorkPerson[];
  accounts: Account[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function link(personId: string, profileId: string | null) {
    setBusy(personId);
    startTransition(async () => {
      const result = await linkPerson(personId, profileId);
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Saved");
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="admin-secondary"
        size="admin-lg"
        aria-label="Link names"
        className="max-sm:px-3"
        onClick={() => setOpen(true)}
      >
        <Link2 className="size-4" />
        <span className="max-sm:sr-only">Link names</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Who is who</DialogTitle>
          </DialogHeader>
          <ul className="divide-y divide-black/[0.06]">
            {people.map((person) => (
              <li
                key={person.id}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_1rem] items-center gap-3 py-2"
              >
                <span className="text-foreground flex min-w-0 text-sm font-medium">
                  <PersonName person={person} />
                </span>
                <SelectShell>
                  <select
                    aria-label={`Account for ${person.name}`}
                    className={SELECT}
                    value={person.profileId ?? ""}
                    disabled={busy === person.id}
                    onChange={(event) =>
                      link(person.id, event.target.value || null)
                    }
                  >
                    <option value="">No account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </SelectShell>
                {busy === person.id ? (
                  <Loader2 className="size-4 animate-spin text-black/55" />
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

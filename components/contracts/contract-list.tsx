import { ChevronRight, FileSignature } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { StateBadge } from "@/components/contracts/contract-parts";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import {
  contractTime,
  revisionLabel,
  type ContractRow,
} from "@/lib/contracts/contract";
import { cn } from "@/lib/utils";

export function ContractList({
  contracts,
  side,
  zone,
  href,
}: {
  contracts: ContractRow[];
  side: "team" | "client";
  zone: string;
  href: string;
}) {
  return (
    <ul
      className={cn(
        PANEL,
        "divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-white",
      )}
    >
      {contracts.map((contract) => (
        <li key={contract.id}>
          <AheadLink
            href={`${href}/${contract.id}`}
            className={cn(
              "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-black/[0.025] sm:px-5",
              FOCUS_RING,
            )}
          >
            <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
              <FileSignature className="size-4" strokeWidth={1.7} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {contract.title}
              </span>
              <span className="text-muted-foreground block truncate text-[13px] tabular-nums">
                {revisionLabel(contract)},{" "}
                {contractTime(contract.movedAt, zone)}
              </span>
              <span className="mt-1.5 block sm:hidden">
                <StateBadge revision={contract} side={side} />
              </span>
            </span>
            <span className="max-sm:hidden">
              <StateBadge revision={contract} side={side} />
            </span>
            <ChevronRight className="text-muted-foreground size-4 shrink-0" />
          </AheadLink>
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useState } from "react";

import type { InviteDraft } from "@/app/(admin)/team/actions";
import { HoverLink } from "@/components/admin/link-wait";
import {
  inState,
  MEMBER_STATES,
  MemberActions,
  type MemberState,
} from "@/components/admin/team/member-actions";
import { Face } from "@/components/admin/team/team-list";
import { FormSelect } from "@/components/common/form-select";
import type { TeamMember } from "@/data/team";
import { FOCUS_RING, INPUT, PANEL, TONE_INK } from "@/lib/admin-ui";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { ROLE_LABELS } from "@/lib/team/records";
import { cn } from "@/lib/utils";

const COLUMNS =
  "grid items-center gap-x-4 pr-16 pl-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:pr-56";

export function EmployeeList({
  people,
  drafts,
  selfId,
}: {
  people: TeamMember[];
  // null for an Admin: accounts are only for the Super Admin.
  drafts: Record<string, InviteDraft> | null;
  selfId: string;
}) {
  const needle = useQuery().trim().toLowerCase();
  const [state, setState] = useState<MemberState>("active");
  const shown = people.filter(
    (person) =>
      inState(person, state) &&
      `${person.fullName} ${person.jobTitle ?? ""}`
        .toLowerCase()
        .includes(needle),
  );

  return (
    <>
      <div className="mb-4">
        <FormSelect
          ariaLabel="Who to show"
          value={state}
          onValueChange={(next) => setState(next as MemberState)}
          triggerClassName={cn(INPUT, "h-10! w-36 md:h-8!")}
          options={MEMBER_STATES}
        />
      </div>
      {shown.length ? (
        <div className={cn(PANEL, "overflow-hidden bg-white")}>
          <div
            className={cn(
              COLUMNS,
              "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs md:grid",
            )}
          >
            <span>Name</span>
            <span>Job title</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((person) => (
              <li key={person.id} className="relative">
                <HoverLink
                  href={`/employees/${person.id}`}
                  mark={false}
                  className={cn(
                    COLUMNS,
                    "py-3 text-[13px] transition-colors duration-150 hover:bg-black/[0.025]",
                    FOCUS_RING,
                    "focus-visible:ring-inset",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Face member={person} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {person.fullName}
                      </span>
                      <JobTitle person={person} className="block md:hidden" />
                    </span>
                  </span>
                  <JobTitle person={person} className="hidden md:block" />
                </HoverLink>
                <div className="absolute inset-y-0 right-3 flex items-center">
                  <MemberActions
                    member={person}
                    draft={drafts?.[person.id] ?? null}
                    isSelf={person.id === selfId}
                    page="/employees"
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nobody matches.
        </p>
      )}
    </>
  );
}

function JobTitle({
  person: { role, jobTitle },
  className,
}: {
  person: TeamMember;
  className: string;
}) {
  const missing = !jobTitle && role !== "owner";
  return (
    <span className={cn("truncate", missing && TONE_INK.warning, className)}>
      {jobTitle ?? (missing ? "Add a job title" : ROLE_LABELS.owner)}
    </span>
  );
}

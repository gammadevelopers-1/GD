"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { FormSelect } from "@/components/common/form-select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { InviteDraft } from "@/app/(admin)/team/actions";
import { MemberMenu } from "@/components/admin/team/member-menu";
import type { TeamAccountState, TeamMember } from "@/data/team";
import { FOCUS_RING, INPUT, PANEL, TONE_SOFT, type Tone } from "@/lib/admin-ui";
import { initials } from "@/lib/projects/format";
import { ROLE_LABELS } from "@/lib/team/records";
import { cn } from "@/lib/utils";

const STATE_LABELS: Record<TeamAccountState, string> = {
  active: "Active",
  invited: "Invited",
  created: "No invite sent",
  archived: "Deactivated",
};

const STATE_TONES: Record<TeamAccountState, Tone> = {
  active: "ok",
  invited: "info",
  created: "warning",
  archived: "danger",
};

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 pr-14 pl-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_8rem_8rem]";

export function TeamList({
  members,
  drafts,
  selfId,
}: {
  members: TeamMember[];
  drafts: Record<string, InviteDraft>;
  selfId: string;
}) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = members.filter(
    (member) =>
      (!role || member.role === role) &&
      `${member.fullName} ${member.email ?? ""} ${ROLE_LABELS[member.role]}`
        .toLowerCase()
        .includes(needle),
  );
  const roles = [...new Set(members.map((member) => member.role))];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <InputGroup className="h-10 min-w-48 flex-1 sm:max-w-72 md:h-8">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search people"
            placeholder="Name or email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </InputGroup>
        <FormSelect
          ariaLabel="Role"
          value={role}
          onValueChange={setRole}
          triggerClassName={cn(INPUT, "h-10! w-36 md:h-8!")}
          options={[
            { value: "", label: "All roles" },
            ...roles.map((item) => ({
              value: item,
              label: ROLE_LABELS[item],
            })),
          ]}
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
            <span>Email</span>
            <span>Role</span>
            <span>Account</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((member) => (
              <li key={member.id} className="relative">
                <Link
                  href={`/team/${member.id}`}
                  className={cn(
                    COLUMNS,
                    "py-3 transition-colors duration-150 hover:bg-black/[0.025]",
                    FOCUS_RING,
                    "focus-visible:ring-inset",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Face member={member} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {member.fullName}
                      </span>
                      <span className="text-muted-foreground block truncate text-[13px] md:hidden">
                        {member.email}
                      </span>
                      <span className="text-muted-foreground block text-[13px] md:hidden">
                        {ROLE_LABELS[member.role]}
                      </span>
                    </span>
                  </span>
                  <span className="text-muted-foreground hidden truncate text-[13px] md:block">
                    {member.email}
                  </span>
                  <span className="hidden text-[13px] md:block">
                    {ROLE_LABELS[member.role]}
                  </span>
                  <span>
                    <StateBadge state={member.state} />
                  </span>
                </Link>
                <div className="absolute inset-y-0 right-2 flex items-center">
                  <MemberMenu
                    member={member}
                    draft={drafts[member.id]}
                    isSelf={member.id === selfId}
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

export function Face({
  member,
  className,
}: {
  member: Pick<TeamMember, "fullName" | "photo" | "isActive">;
  className?: string;
}) {
  return (
    <Avatar
      className={cn(
        "size-9 shrink-0 rounded-full",
        !member.isActive && "opacity-50",
        className,
      )}
    >
      {member.photo ? <AvatarImage src={member.photo} alt="" /> : null}
      <AvatarFallback className="bg-brand text-gd-ink text-xs font-semibold">
        {initials(member.fullName)}
      </AvatarFallback>
    </Avatar>
  );
}

export function StateBadge({ state }: { state: TeamAccountState }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        TONE_SOFT[STATE_TONES[state]],
      )}
    >
      {STATE_LABELS[state]}
    </span>
  );
}

"use client";

import { useState } from "react";
import { FormSelect } from "@/components/common/form-select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { InviteDraft } from "@/app/(admin)/team/actions";
import {
  inState,
  MEMBER_STATES,
  MemberActions,
  type MemberState,
} from "@/components/admin/team/member-actions";
import { EditMember } from "@/components/admin/team/member-dialogs";
import type { TeamAccountState, TeamMember } from "@/data/team";
import { FOCUS_RING, INPUT, PANEL, TONE_SOFT, type Tone } from "@/lib/admin-ui";
import { formatDate, initials } from "@/lib/projects/format";
import { ROLE_LABELS } from "@/lib/team/records";
import { useQuery } from "@/lib/hooks/use-search-scope";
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
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 pr-16 pl-4 md:pr-56 lg:grid-cols-[minmax(0,1fr)_6rem_6.5rem_7rem_7rem]";

const day = (value: string | null) =>
  value ? formatDate(value.slice(0, 10)) : null;

export function TeamList({
  members,
  drafts,
  selfId,
}: {
  members: TeamMember[];
  drafts: Record<string, InviteDraft>;
  selfId: string;
}) {
  const query = useQuery();
  const [role, setRole] = useState("");
  const [state, setState] = useState<MemberState>("active");
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const needle = query.trim().toLowerCase();
  const shown = members.filter(
    (member) =>
      inState(member, state) &&
      (!role || member.role === role) &&
      `${member.fullName} ${member.email ?? ""} ${ROLE_LABELS[member.role]}`
        .toLowerCase()
        .includes(needle),
  );
  const roles = [...new Set(members.map((member) => member.role))];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <FormSelect
          ariaLabel="Who to show"
          value={state}
          onValueChange={(next) => setState(next as MemberState)}
          triggerClassName={cn(INPUT, "h-10! w-36 md:h-8!")}
          options={MEMBER_STATES}
        />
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
              "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs lg:grid",
            )}
          >
            <span>Name</span>
            <span>Role</span>
            <span>Invited</span>
            <span>First signed in</span>
            <span>Account</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((member) => (
              <li key={member.id} className="relative">
                <button
                  type="button"
                  onClick={() => setEditing(member)}
                  className={cn(
                    COLUMNS,
                    "w-full py-3 text-left transition-colors duration-150 hover:bg-black/[0.025]",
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
                      <span className="text-muted-foreground block truncate text-[13px]">
                        {member.email}
                      </span>
                      <span className="text-muted-foreground block text-[13px] tabular-nums lg:hidden">
                        {ROLE_LABELS[member.role]}
                        {member.activatedAt
                          ? `, first signed in ${day(member.activatedAt)}`
                          : member.invitedAt
                            ? `, invited ${day(member.invitedAt)}`
                            : ""}
                      </span>
                    </span>
                  </span>
                  <span className="hidden text-[13px] lg:block">
                    {ROLE_LABELS[member.role]}
                  </span>
                  <When at={member.invitedAt} />
                  <When at={member.activatedAt} />
                  <span>
                    <StateBadge state={member.state} />
                  </span>
                </button>
                <div className="absolute inset-y-0 right-3 flex items-center">
                  <MemberActions
                    member={member}
                    draft={drafts[member.id]}
                    isSelf={member.id === selfId}
                    page="/team"
                    onEdit={() => setEditing(member)}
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
      {editing ? (
        <EditMember
          member={editing}
          isSelf={editing.id === selfId}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function When({ at }: { at: string | null }) {
  return (
    <span
      className={cn(
        "hidden text-[13px] tabular-nums lg:block",
        !at && "text-muted-foreground",
      )}
    >
      {day(at) ?? "Not yet"}
    </span>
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

"use client";

import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { HoverLink } from "@/components/admin/link-wait";
import { Face } from "@/components/admin/team/team-list";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { Employee } from "@/data/employees";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import type { Totals } from "@/lib/attendance/days";
import { formatMoney } from "@/lib/projects/format";
import { ROLE_LABELS } from "@/lib/team/records";
import { cn } from "@/lib/utils";

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_1rem] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_8rem_7rem_1rem]";

export type EmployeeRow = Employee & { year: Totals | null };

export function EmployeeList({ employees }: { employees: EmployeeRow[] }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = employees.filter(({ fullName, record, email }) =>
    `${fullName} ${record.jobTitle ?? ""} ${record.phone ?? ""} ${email ?? ""}`
      .toLowerCase()
      .includes(needle),
  );

  return (
    <>
      <InputGroup className="mb-4 h-10 sm:max-w-72 md:h-8">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Search employees"
          placeholder="Name, job title or phone"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </InputGroup>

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
            <span>Phone</span>
            <span>Salary</span>
            <span>Leaves taken</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((person) => {
              const { jobTitle, phone, salaryAmount } = person.record;
              return (
                <li key={person.id}>
                  <HoverLink
                    href={`/employees/${person.id}`}
                    mark={false}
                    className={cn(
                      COLUMNS,
                      "py-3 text-[13px] tabular-nums transition-colors duration-150 hover:bg-black/[0.025]",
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
                        <span className="text-muted-foreground block truncate">
                          <span className="md:hidden">
                            {jobTitle ?? ROLE_LABELS[person.role]}
                          </span>
                          <span className="hidden md:inline">
                            {ROLE_LABELS[person.role]}
                          </span>
                        </span>
                        {phone ? (
                          <span className="text-muted-foreground block truncate md:hidden">
                            {phone}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <Cell>{jobTitle}</Cell>
                    <Cell>{phone}</Cell>
                    <Cell>
                      {salaryAmount === null
                        ? null
                        : formatMoney(salaryAmount, "PKR")}
                    </Cell>
                    <Cell>
                      {person.year
                        ? `${person.year.off} of ${person.year.leaves}`
                        : null}
                    </Cell>
                    <ChevronRight className="text-muted-foreground size-4" />
                  </HoverLink>
                </li>
              );
            })}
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

function Cell({ children }: { children: React.ReactNode }) {
  return <span className="hidden truncate md:block">{children}</span>;
}

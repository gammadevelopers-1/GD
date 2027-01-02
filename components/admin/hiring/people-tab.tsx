"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";

import {
  giveHiringAccess,
  removeHiringAccess,
  setHiringAccessLevel,
} from "@/app/(admin)/hiring/actions";
import { CopyLink } from "@/components/admin/hiring/parts";
import {
  Choose,
  ConfirmButton,
  FormDialog,
  FormField,
  Pills,
} from "@/components/admin/sales/controls";
import { Blank, ToneBadge } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { initials } from "@/components/admin/work/face";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type {
  AccessRow,
  CampaignRow,
  HiringPerson,
  Interviewer,
} from "@/data/hiring";
import { hoursText } from "@/lib/hiring/fields";

export type People = {
  access: AccessRow[];
  team: HiringPerson[];
  campaigns: CampaignRow[];
};

const LEVELS = [
  { value: "write", label: "Interviewer" },
  { value: "read", label: "Can view" },
];

export function PeopleTab({
  campaignId,
  people: { access, team, campaigns },
  interviewers,
}: {
  campaignId: string;
  people: People;
  interviewers: Interviewer[];
}) {
  const [adding, setAdding] = useState(false);
  const free = team.filter(
    (person) =>
      !access.some((row) => row.kind === "team" && row.personId === person.id),
  );
  const add = (
    <Button
      type="button"
      size="lg"
      className="shrink-0"
      onClick={() => setAdding(true)}
    >
      <UserPlus data-icon="inline-start" />
      Add person
    </Button>
  );

  return (
    <div>
      {access.length ? (
        <>
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-[15px] leading-6 font-medium">
              Who can see this campaign
            </h2>
            {add}
          </div>
          <ul className="@container space-y-1.5">
            {access.map((row) => (
              <PersonRow
                key={row.id}
                row={row}
                interviewer={interviewers.find(
                  (item) => item.id === row.personId,
                )}
              />
            ))}
          </ul>
        </>
      ) : (
        <Blank
          icon={Users}
          title="Nobody added yet"
          text="Add someone to interview or to look at the applicants. They see this campaign only."
          action={add}
        />
      )}

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add person"
      >
        {adding ? (
          <AddPersonForm
            campaignId={campaignId}
            team={free}
            campaigns={campaigns}
            onDone={() => setAdding(false)}
          />
        ) : null}
      </FormDialog>
    </div>
  );
}

function PersonRow({
  row,
  interviewer,
}: {
  row: AccessRow;
  interviewer: Interviewer | undefined;
}) {
  const { pending, save } = useSave();
  const missing = !row.signedIn
    ? "Has not joined yet"
    : !row.canChange
      ? ""
      : !interviewer?.calendarEmail
        ? "No calendar yet"
        : !interviewer.hours
          ? "No hours yet"
          : "";
  const hours = row.canChange && !missing ? interviewer?.hours : null;
  return (
    <li className="bg-muted grid grid-cols-[2.25rem_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-2.5 rounded-2xl px-4 py-3 @3xl:grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_9rem_2rem] @3xl:px-5">
      <Avatar className="size-9 after:hidden">
        <AvatarFallback className="bg-background text-foreground text-[13px] font-medium">
          {initials(row.fullName)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-[15px] leading-6 font-medium">
          {row.fullName}
        </p>
        <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
          {row.email}
        </p>
      </div>
      <div className="min-w-0 empty:hidden @max-3xl:col-span-2 @max-3xl:col-start-2 @max-3xl:row-start-2 @3xl:empty:block">
        {missing ? (
          <ToneBadge tone="warning">{missing}</ToneBadge>
        ) : hours ? (
          <p className="text-muted-foreground text-[13px] leading-5">
            {hoursText(hours.week)}, {hours.minutes} min each
          </p>
        ) : null}
      </div>
      <div className="@max-3xl:col-span-2 @max-3xl:col-start-2 @max-3xl:row-start-3">
        <Choose
          label={`What ${row.fullName} can do`}
          value={row.canChange ? "write" : "read"}
          disabled={pending}
          onChange={(level) =>
            save(() => setHiringAccessLevel(row.id, level === "write"), {
              notice: "Saved",
              loud: true,
            })
          }
          options={LEVELS}
        />
      </div>
      <div className="@max-3xl:col-start-3 @max-3xl:row-start-1">
        <ConfirmButton
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          aria-label={`Remove ${row.fullName}`}
          question={`Remove ${row.fullName}?`}
          note="They stop seeing this campaign straight away. Other campaigns they were given stay."
          confirm="Remove"
          pending={pending}
          onConfirm={() =>
            save(() => removeHiringAccess(row.id), {
              notice: "Removed",
              loud: true,
            })
          }
        >
          <X />
        </ConfirmButton>
      </div>
    </li>
  );
}

const OUTSIDE = "outside";

function AddPersonForm({
  campaignId,
  team,
  campaigns,
  onDone,
}: {
  campaignId: string;
  team: HiringPerson[];
  campaigns: CampaignRow[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [who, setWho] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState("write");
  const [also, setAlso] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [handOver, setHandOver] = useState<{
    message: string;
    link: string;
  } | null>(null);
  const { pending, problem, save } = useSave();
  const others = campaigns.filter(
    (campaign) => campaign.id !== campaignId && campaign.isOpen,
  );

  if (handOver) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-6">{handOver.message}</p>
        <p className="bg-muted rounded-lg px-3 py-2 text-[13px] break-all select-all">
          {handOver.link}
        </p>
        <DialogFooter>
          <CopyLink link={handOver.link} />
          <Button type="button" size="lg" onClick={onDone}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            giveHiringAccess({
              campaignIds: [campaignId, ...also],
              teamId: who === OUTSIDE ? null : who,
              outside: who === OUTSIDE ? { fullName, email } : null,
              canChange: level === "write",
            }),
          {
            done: (result) => {
              router.refresh();
              if (result.link) {
                setHandOver({ message: result.message, link: result.link });
                return;
              }
              toast.success(result.message);
              onDone();
            },
          },
        );
      }}
    >
      <FormField label="Who" htmlFor="person-who">
        <Choose
          id="person-who"
          label="Who"
          value={who}
          onChange={setWho}
          options={[
            { value: "", label: "Pick a person" },
            ...team.map((person) => ({ value: person.id, label: person.name })),
            { value: OUTSIDE, label: "Someone outside the team" },
          ]}
        />
      </FormField>

      {who === OUTSIDE ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Name" htmlFor="person-name">
            <Input
              id="person-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Sara Khan"
              maxLength={120}
              autoComplete="off"
              className="h-9 md:h-8"
            />
          </FormField>
          <FormField label="Email" htmlFor="person-email">
            <Input
              id="person-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="sara@company.com"
              maxLength={254}
              autoComplete="off"
              className="h-9 md:h-8"
            />
          </FormField>
        </div>
      ) : null}

      <FormField label="They can">
        <Pills
          label="They can"
          value={level}
          onChange={setLevel}
          options={[
            { value: "write", label: "Interview and score" },
            { value: "read", label: "Only view" },
          ]}
        />
      </FormField>

      {others.length ? (
        more ? (
          <FormField label="Also on">
            <div className="max-h-40 overflow-y-auto">
              <Pills
                many
                label="Also on"
                value={also}
                onChange={setAlso}
                options={others.map((campaign) => ({
                  value: campaign.id,
                  label: campaign.title,
                }))}
              />
            </div>
          </FormField>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground -ml-2"
            onClick={() => setMore(true)}
          >
            Add them to other campaigns too
          </Button>
        )
      ) : null}

      <FormEnd
        pending={pending}
        disabled={!who}
        label="Add person"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

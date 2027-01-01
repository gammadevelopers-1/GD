"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UserPlus, X } from "lucide-react";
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
import { Panel, ToneBadge } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AccessRow, CampaignRow, HiringPerson } from "@/data/hiring";

const LEVELS = [
  { value: "read", label: "Can view" },
  { value: "write", label: "Interviewer" },
];

export function AccessPanel({
  campaignId,
  access,
  people,
  campaigns,
}: {
  campaignId: string;
  access: AccessRow[];
  people: HiringPerson[];
  campaigns: CampaignRow[];
}) {
  const [giving, setGiving] = useState(false);
  return (
    <Panel soft className="mb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] leading-6 font-medium">
            Who else can see it
          </p>
          <p className="text-muted-foreground text-[13px] leading-5">
            They see this campaign&apos;s applicants and CVs, nothing else, and
            get no alerts.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="shrink-0"
          onClick={() => setGiving(true)}
        >
          <UserPlus data-icon="inline-start" />
          Give access
        </Button>
      </div>

      {access.length ? (
        <ul className="border-border mt-4 divide-y border-t">
          {access.map((row) => (
            <AccessItem key={row.id} row={row} />
          ))}
        </ul>
      ) : null}

      <FormDialog
        open={giving}
        onClose={() => setGiving(false)}
        title="Give access"
        note="Pick a person and the campaigns they can see."
        wide
      >
        {giving ? (
          <GiveAccessForm
            campaignId={campaignId}
            people={people.filter(
              (person) =>
                !access.some(
                  (row) => row.kind === "team" && row.personId === person.id,
                ),
            )}
            campaigns={campaigns}
            onDone={() => setGiving(false)}
          />
        ) : null}
      </FormDialog>
    </Panel>
  );
}

function AccessItem({ row }: { row: AccessRow }) {
  const { pending, save } = useSave();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-[14px] leading-6 font-medium">
            {row.fullName}
          </p>
          <ToneBadge tone={row.kind === "team" ? "info" : "muted"}>
            {row.kind === "team" ? "Team" : "Outside"}
          </ToneBadge>
        </div>
        <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
          {row.email}
          {row.signedIn ? "" : " · has not set a password yet"}
        </p>
      </div>
      <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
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
      <ConfirmButton
        variant="ghost"
        size="icon-lg"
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
    </li>
  );
}

function GiveAccessForm({
  campaignId,
  people,
  campaigns,
  onDone,
}: {
  campaignId: string;
  people: HiringPerson[];
  campaigns: CampaignRow[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [who, setWho] = useState(people.length ? "team" : "outside");
  const [teamId, setTeamId] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState<string[]>([campaignId]);
  const [level, setLevel] = useState("read");
  const [handOver, setHandOver] = useState<{
    message: string;
    link: string;
  } | null>(null);
  const { pending, problem, save } = useSave();

  if (handOver) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-6">{handOver.message}</p>
        <div className="bg-muted flex items-center gap-3 rounded-xl px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-[13px] select-all">
            {handOver.link}
          </p>
          <CopyLink link={handOver.link} className="shrink-0" />
        </div>
        <DialogFooter>
          <Button type="button" size="lg" onClick={onDone}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            giveHiringAccess({
              campaignIds: picked,
              teamId: who === "team" ? teamId : null,
              outside: who === "outside" ? { fullName, email } : null,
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
      <FormField label="Who">
        <Pills
          label="Who"
          value={who}
          onChange={(value) => value && setWho(value)}
          options={[
            { value: "team", label: "Team member" },
            { value: "outside", label: "Someone outside the team" },
          ]}
        />
      </FormField>

      {who === "team" ? (
        <FormField label="Team member" htmlFor="access-person">
          {people.length ? (
            <Choose
              id="access-person"
              label="Team member"
              value={teamId}
              onChange={setTeamId}
              options={[
                { value: "", label: "Pick a person" },
                ...people.map((person) => ({
                  value: person.id,
                  label: person.name,
                })),
              ]}
            />
          ) : (
            <p className="text-muted-foreground text-[13px] leading-5">
              Everyone on the team already has it.
            </p>
          )}
        </FormField>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2">
          <FormField label="Name" htmlFor="access-name">
            <Input
              id="access-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Sara Khan"
              maxLength={120}
              autoComplete="off"
              className="h-9 md:h-8"
            />
          </FormField>
          <FormField label="Email" htmlFor="access-email">
            <Input
              id="access-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="sara@company.com"
              maxLength={254}
              autoComplete="off"
              className="h-9 md:h-8"
            />
          </FormField>
          <p className="text-muted-foreground text-[12px] leading-4 sm:col-span-2">
            They get an email to set a password, then sign in on the client
            portal and see only these campaigns.
          </p>
        </div>
      )}

      <FormField label="Campaigns">
        <Pills
          label="Campaigns"
          many
          value={picked}
          onChange={setPicked}
          options={campaigns.map((campaign) => ({
            value: campaign.id,
            label: campaign.isOpen
              ? campaign.title
              : `${campaign.title} (closed)`,
          }))}
        />
      </FormField>

      <FormField label="What they can do" htmlFor="access-level">
        <Choose
          id="access-level"
          label="What they can do"
          value={level}
          onChange={setLevel}
          options={[
            { value: "read", label: "Can view: applicants and CVs" },
            {
              value: "write",
              label: "Interviewer: also the guide, scoring and status",
            },
          ]}
        />
      </FormField>

      <FormEnd
        pending={pending}
        disabled={!picked.length || (who === "team" && !teamId)}
        label="Give access"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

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
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AccessRow, CampaignRow, HiringPerson } from "@/data/hiring";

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
}: {
  campaignId: string;
  people: People;
}) {
  const [adding, setAdding] = useState(false);
  const free = team.filter(
    (person) =>
      !access.some((row) => row.kind === "team" && row.personId === person.id),
  );
  return (
    <div className="max-w-3xl">
      <div className="mb-3 flex items-start justify-between gap-4">
        <p className="text-muted-foreground text-[14px] leading-6">
          {access.length
            ? "They see this campaign only."
            : "Add someone to interview or to look at the applicants. They see this campaign only."}
        </p>
        <Button
          type="button"
          size="lg"
          className="shrink-0"
          onClick={() => setAdding(true)}
        >
          <UserPlus data-icon="inline-start" />
          Add person
        </Button>
      </div>

      {access.length ? (
        <ul className="bg-muted divide-border divide-y rounded-2xl px-4 sm:px-5">
          {access.map((row) => (
            <PersonRow key={row.id} row={row} />
          ))}
        </ul>
      ) : null}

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

function PersonRow({ row }: { row: AccessRow }) {
  const { pending, save } = useSave();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_8.5rem_auto] items-center gap-x-2 py-3 sm:gap-x-3">
      <div className="min-w-0">
        <p className="truncate text-[14px] leading-5 font-medium">
          {row.fullName}
        </p>
        <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
          {row.signedIn ? row.email : "Has not set a password yet"}
        </p>
      </div>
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

"use client";

import Image from "next/image";
import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import {
  Bell,
  BellOff,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Search,
  Send,
  Smartphone,
  Tablet,
} from "lucide-react";
import {
  endEveryUserSession,
  endUserSession,
  revokeSession,
  signOutEverywhere,
} from "@/app/(admin)/settings/actions";
import { ConfirmAction } from "@/components/admin/projects/modal";
import { useInstall } from "@/components/admin/install-app";
import { TurnOnPush } from "@/components/admin/push-prompt";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { MySession, PersonSessions } from "@/data/sessions";
import { describeDevice } from "@/lib/sessions/user-agent";
import { IDLE_FORM, type SimpleFormState } from "@/lib/projects/form-state";
import { ROLE_LABELS } from "@/lib/team/records";
import { timeAgo } from "@/lib/projects/format";
import { BUTTON_SECONDARY, FOCUS_RING, TONE_SOFT } from "@/lib/admin-ui";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "@/components/ui/sonner";
import {
  type PushState,
  testPush,
  turnPushOff,
  usePush,
} from "@/lib/hooks/use-push";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

function Panel({
  title,
  children,
  tone = "default",
}: {
  title: string;
  children: React.ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <Card
      className={cn(
        "py-0 shadow-none",
        tone === "danger"
          ? "border-red-700/20 bg-red-600/[0.03]"
          : "bg-gd-panel border-black/[0.07]",
      )}
    >
      <CardContent className="p-5">
        <h2
          className={cn(
            "mb-4 font-mono text-[9px] tracking-[0.16em] uppercase",
            tone === "danger" ? "text-red-700" : "text-black/55",
          )}
        >
          {title}
        </h2>
        {children}
      </CardContent>
    </Card>
  );
}

function DeviceIcon({ kind }: { kind: MySession["device"]["kind"] }) {
  if (kind === "mobile") return <Smartphone className="size-4" />;
  if (kind === "tablet") return <Tablet className="size-4" />;
  return <Monitor className="size-4" />;
}

function since(value: string) {
  const span = timeAgo(value);
  return span === "now" ? "just now" : `${span} ago`;
}

function SessionRow({ session }: { session: MySession }) {
  const [ending, startEnding] = useTransition();

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-white px-3.5 py-3 transition-colors duration-150",
        session.current
          ? "border-brand/45 bg-brand/[0.04]"
          : "border-black/[0.07] hover:border-black/[0.14]",
      )}
    >
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg",
          session.current
            ? "bg-brand/12 text-gd-green-deep"
            : "bg-black/[0.05] text-black/55",
        )}
      >
        <DeviceIcon kind={session.device.kind} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-black/85">
          {describeDevice(session.device)}
          {session.current ? (
            <Badge
              variant="outline"
              className={cn("rounded-full font-semibold", TONE_SOFT.ok)}
            >
              This device
            </Badge>
          ) : null}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-black/42 tabular-nums">
          {session.ip ?? "Address not recorded"} · signed in{" "}
          {since(session.createdAt)}
          {session.current ? null : ` · active ${since(session.lastSeenAt)}`}
        </p>
      </div>

      {session.current ? null : (
        <form
          action={(formData) => startEnding(() => revokeSession(formData))}
          className="shrink-0"
        >
          <input type="hidden" name="sessionId" value={session.id} />
          <Button
            type="submit"
            variant="outline"
            disabled={ending}
            className={cn(
              BUTTON_SECONDARY,
              "h-8.5 px-3 text-xs hover:border-red-700/40 hover:text-red-700",
            )}
          >
            {ending ? <Loader2 className="size-3.5 animate-spin" /> : null}
            End
          </Button>
        </form>
      )}
    </li>
  );
}

export function SessionsPanel({ sessions }: { sessions: MySession[] }) {
  const [leaving, startLeaving] = useTransition();

  return (
    <Panel title={`Active sessions · ${sessions.length}`}>
      {sessions.length ? (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <SessionRow key={session.id} session={session} />
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-black/55">
          No sessions on record for this account.
        </p>
      )}

      <p className="mt-3 text-[11.5px] text-black/55">
        Last-active time follows token refresh, roughly hourly, so it reads as
        &ldquo;around then&rdquo; rather than to the minute.
      </p>

      <div className="mt-3.5 border-t border-black/[0.06] pt-3.5">
        <ConfirmAction
          label={
            <span className="inline-flex items-center gap-1.5">
              <LogOut className="size-3.5" />
              Sign out everywhere
            </span>
          }
          confirmLabel="Sign out everywhere"
          question="Sign out of every browser, including this one?"
          pending={leaving}
          className={cn(
            BUTTON_SECONDARY,
            "h-9.5 px-3.5 text-xs hover:border-red-700/40 hover:text-red-700",
          )}
          onConfirm={() => startLeaving(() => signOutEverywhere())}
        />
      </div>
    </Panel>
  );
}

const PUSH_LABEL: Record<PushState, string> = {
  loading: "Checking",
  unavailable: "Not set up",
  unsupported: "Not supported",
  install: "Not installed",
  blocked: "Blocked",
  off: "Off",
  on: "On",
};

const PUSH_TONE: Record<PushState, string> = {
  loading: TONE_SOFT.muted,
  unavailable: TONE_SOFT.muted,
  unsupported: TONE_SOFT.muted,
  install: TONE_SOFT.warning,
  blocked: TONE_SOFT.danger,
  off: TONE_SOFT.warning,
  on: TONE_SOFT.ok,
};

const PUSH_COPY: Partial<Record<PushState, string>> = {
  unsupported: "This browser cannot show notifications.",
  install: "Tap Share, then Add to Home Screen, and open it from there.",
  blocked:
    "Allow them for this site in the browser. On a phone, also turn them on for Chrome in the phone's settings.",
  off: "Tasks, chats, meetings and follow ups that need you.",
  on: "Tasks, chats, meetings and follow ups that need you.",
};

export function PushPanel() {
  const { state } = usePush();
  const [testing, startTest] = useTransition();
  const [stopping, startStop] = useTransition();
  const small = cn(BUTTON_SECONDARY, "h-9 md:h-8 px-3.5 text-xs");

  return (
    <Panel title="This device">
      <div
        className={cn(
          "flex items-start gap-3.5 rounded-[14px] border p-4",
          state === "on"
            ? "border-gd-green-edge/35 bg-brand/[0.06]"
            : "border-black/10 bg-white",
        )}
      >
        <span className="bg-gd-panel-dark text-brand grid size-10.5 shrink-0 place-items-center rounded-xl">
          {state === "blocked" ? (
            <BellOff className="size-5" />
          ) : (
            <Bell className="size-5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-black/85">
            Notifications
            <Badge
              variant="outline"
              className={cn("rounded-full font-semibold", PUSH_TONE[state])}
            >
              {PUSH_LABEL[state]}
            </Badge>
          </p>

          {PUSH_COPY[state] ? (
            <p className="mt-1 text-[12.5px] leading-[1.5] text-black/55">
              {PUSH_COPY[state]}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
            {state === "off" ? <TurnOnPush className="h-9 md:h-8" /> : null}
            {state === "on" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={testing}
                  onClick={() =>
                    startTest(async () => {
                      if (!(await testPush()))
                        toast.error("The test could not be sent. Try again.");
                    })
                  }
                  className={small}
                >
                  {testing ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Send className="size-3.5" />
                  )}
                  Send a test
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={stopping}
                  onClick={() => startStop(() => turnPushOff())}
                  className={small}
                >
                  <BellOff className="size-3.5" />
                  Turn off
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function AppPanel() {
  const { installed } = usePush();
  const { install, pending, steps } = useInstall();

  return (
    <Panel title="This device">
      <div
        className={cn(
          "flex items-start gap-3.5 rounded-[14px] border p-4",
          installed
            ? "border-gd-green-edge/35 bg-brand/[0.06]"
            : "border-black/10 bg-white",
        )}
      >
        <Image
          src="/pwa/icon-192.png"
          alt=""
          width={42}
          height={42}
          className="size-10.5 shrink-0 rounded-xl"
        />

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-black/85">
            Gamma Developers
            <Badge
              variant="outline"
              className={cn(
                "rounded-full font-semibold",
                installed ? TONE_SOFT.ok : TONE_SOFT.warning,
              )}
            >
              {installed ? "Installed" : "Not installed"}
            </Badge>
          </p>
          <p className="mt-1 text-[12.5px] leading-[1.5] text-black/55">
            {installed
              ? "Open it from your home screen or app list."
              : "Open it from your home screen and get notifications on your phone."}
          </p>

          {installed ? null : (
            <Button
              type="button"
              variant="admin-primary"
              size="admin-sm"
              disabled={pending}
              onClick={install}
              className="mt-3 h-9 text-[13px]! md:h-8"
            >
              {pending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Download app
            </Button>
          )}
        </div>
      </div>

      {steps}
    </Panel>
  );
}

function useActionToast(state: SimpleFormState) {
  useEffect(() => {
    if (!state.message) return;
    if (state.status === "success") toast.success(state.message);
    if (state.status === "error") toast.error(state.message);
  }, [state]);
}

function PersonSessionRow({
  session,
  person,
}: {
  session: MySession;
  person: PersonSessions;
}) {
  const [state, end, ending] = useActionState(endUserSession, IDLE_FORM);
  useActionToast(state);

  const device = describeDevice(session.device);

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-white px-3.5 py-3 transition-colors duration-150",
        session.current
          ? "border-brand/45 bg-brand/[0.04]"
          : "border-black/[0.07] hover:border-black/[0.14]",
      )}
    >
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg",
          session.current
            ? "bg-brand/12 text-gd-green-deep"
            : "bg-black/[0.05] text-black/55",
        )}
      >
        <DeviceIcon kind={session.device.kind} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-black/85">
          {device}
          {session.current ? (
            <Badge
              variant="outline"
              className={cn("rounded-full font-semibold", TONE_SOFT.ok)}
            >
              This device
            </Badge>
          ) : null}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-black/42 tabular-nums">
          {session.ip ?? "Address not recorded"} · signed in{" "}
          {since(session.createdAt)} · active {since(session.lastSeenAt)}
        </p>
      </div>

      {session.current ? null : (
        <ConfirmAction
          label={
            <span className="inline-flex items-center gap-1.5">
              <LogOut className="size-3.5" />
              Sign out
            </span>
          }
          confirmLabel="Sign out device"
          question={`${person.name}'s ${device} stops working once its current access token expires, within the hour.`}
          pending={ending}
          className={cn(
            BUTTON_SECONDARY,
            "h-9 shrink-0 px-3 text-xs hover:border-red-700/40 hover:text-red-700 md:h-8",
          )}
          onConfirm={() => {
            const data = new FormData();
            data.set("sessionId", session.id);
            end(data);
          }}
        />
      )}
    </li>
  );
}

function PersonCard({
  person,
  open,
  onOpenChange,
}: {
  person: PersonSessions;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [state, endAll, ending] = useActionState(
    endEveryUserSession,
    IDLE_FORM,
  );
  useActionToast(state);

  const count = person.sessions.length;
  const newest = person.sessions[0];

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
    >
      <div
        className={cn(
          "bg-paper flex items-center gap-3 px-3.5 py-3",
          open && "border-b border-black/[0.06]",
        )}
      >
        <CollapsibleTrigger asChild>
          <Button
            variant="bare"
            size="none"
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${person.name}`}
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md text-black/55 transition duration-150 hover:bg-black/[0.06] hover:text-black",
              FOCUS_RING,
            )}
          >
            <ChevronRight
              className={cn(
                "size-4 transition-transform duration-200 motion-reduce:transition-none",
                open && "rotate-90",
              )}
            />
          </Button>
        </CollapsibleTrigger>

        <span className="bg-gd-panel-dark text-brand grid size-9.5 shrink-0 place-items-center rounded-xl font-mono text-[12px] font-semibold">
          {person.initials}
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-black/85">
            {person.name}
            <span
              className={cn(
                "rounded-full border px-1.5 py-px font-mono text-[8.5px] tracking-[0.1em] uppercase",
                person.role === "owner" ? TONE_SOFT.ok : TONE_SOFT.muted,
              )}
            >
              {ROLE_LABELS[person.role]}
            </span>
            {person.isYou ? (
              <span
                className={cn(
                  "rounded-full border px-1.5 py-px font-mono text-[8.5px] tracking-[0.1em] uppercase",
                  TONE_SOFT.info,
                )}
              >
                You
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 truncate text-[11.5px] text-black/55">
            {person.email} ·{" "}
            <b className="font-semibold text-black/70">
              {count} active device{count === 1 ? "" : "s"}
            </b>
            {newest ? ` · active ${since(newest.lastSeenAt)}` : null}
          </p>
        </div>

        {count ? (
          <ConfirmAction
            label={
              <span className="inline-flex items-center gap-1.5">
                <LogOut className="size-3.5" />
                Sign out all
              </span>
            }
            confirmLabel="Sign out all"
            question={`Every device ${person.name} is signed in on stops working within the hour.${person.isYou ? " The browser you are in now is left alone. End it from Your devices." : ""}`}
            pending={ending}
            className={cn(
              BUTTON_SECONDARY,
              "h-9 shrink-0 px-3 text-xs hover:border-red-700/40 hover:text-red-700 md:h-8",
            )}
            onConfirm={() => {
              const data = new FormData();
              data.set("profileId", person.profileId);
              endAll(data);
            }}
          />
        ) : (
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              TONE_SOFT.muted,
            )}
          >
            Nothing signed in
          </span>
        )}
      </div>

      <CollapsibleContent>
        {count ? (
          <ul className="space-y-2 p-3.5">
            {person.sessions.map((session) => (
              <PersonSessionRow
                key={session.id}
                session={session}
                person={person}
              />
            ))}
          </ul>
        ) : (
          <p className="px-3.5 py-3.5 text-[12px] text-black/55">
            No device is signed in to this account.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function UserSessionsPanel({ people }: { people: PersonSessions[] }) {
  const [query, setQuery] = useState("");
  const [shut, setShut] = useState<Record<string, boolean>>({});

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;
    return people.filter((person) =>
      `${person.name} ${person.email} ${ROLE_LABELS[person.role]}`
        .toLowerCase()
        .includes(needle),
    );
  }, [people, query]);

  const allShut =
    shown.length > 0 && shown.every((person) => shut[person.profileId]);
  const live = people.reduce(
    (total, person) => total + person.sessions.length,
    0,
  );

  return (
    <Panel title={`Signed in · ${live} device${live === 1 ? "" : "s"}`}>
      <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-45 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.75 -translate-y-1/2 text-black/55" />
          <Input
            variant="admin"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search people…"
            aria-label="Search people"
            className="h-9.5 pl-9"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const next: Record<string, boolean> = {};
            for (const person of shown) next[person.profileId] = !allShut;
            setShut(next);
          }}
          className={cn(BUTTON_SECONDARY, "h-9.5 px-3.5 text-xs")}
        >
          {allShut ? (
            <ChevronsUpDown className="size-3.5" />
          ) : (
            <ChevronsDownUp className="size-3.5" />
          )}
          {allShut ? "Expand all" : "Collapse all"}
        </Button>
      </div>

      {shown.length ? (
        <div className="space-y-2.5">
          {shown.map((person) => (
            <PersonCard
              key={person.profileId}
              person={person}
              open={!shut[person.profileId]}
              onOpenChange={(next) =>
                setShut((current) => ({
                  ...current,
                  [person.profileId]: !next,
                }))
              }
            />
          ))}
        </div>
      ) : (
        <p className="py-2 text-[12px] text-black/55">
          Nobody matches “{query}”.
        </p>
      )}
    </Panel>
  );
}

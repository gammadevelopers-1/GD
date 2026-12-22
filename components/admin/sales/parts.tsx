import Link from "next/link";
import { AlertCircle, ChevronLeft, type LucideIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { WaitIcon } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { TONE_FILL, type Tone } from "@/lib/admin-ui";
import {
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  type Stage,
  type Temperature,
} from "@/lib/sales/stages";
import type { Call } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export const RING =
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function BackLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground mb-1 -ml-1 inline-flex items-center gap-1 rounded-md pr-1.5 text-[13px] leading-6 transition-colors duration-150"
    >
      <WaitIcon icon={ChevronLeft} className="size-4" />
      {children}
    </Link>
  );
}

export function SalesHeading({
  title,
  note,
  below,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  below?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-wrap justify-between gap-x-4 gap-y-3",
        below ? "items-start" : "items-center",
      )}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl leading-8 font-semibold tracking-[-0.03em] sm:text-[28px] sm:leading-9">
            {title}
          </h1>
          {note}
        </div>
        {below ? (
          <p className="text-muted-foreground mt-0.5 text-[15px] leading-6 tabular-nums">
            {below}
          </p>
        ) : null}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}

export function Panel({
  title,
  action,
  soft,
  className,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  soft?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card
      className={cn(
        "min-w-0",
        soft && "bg-muted rounded-2xl ring-0",
        className,
      )}
    >
      {title ? (
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            {title}
          </CardTitle>
          {action ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
      ) : null}
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  );
}

export function Blank({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <Empty className="min-h-64 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}

const TONE_BADGE = {
  ok: "success",
  warning: "warning",
  danger: "destructive",
  info: "info",
  muted: "secondary",
} as const satisfies Record<Tone, string>;

export function ToneBadge({
  tone,
  children,
}: {
  tone: Tone;
  children: React.ReactNode;
}) {
  return <Badge variant={TONE_BADGE[tone]}>{children}</Badge>;
}

export function StatusPill({ call, now }: { call: Call; now: number }) {
  if (call.status === "done") return <ToneBadge tone="ok">Done</ToneBadge>;
  if (call.status === "no_show")
    return <ToneBadge tone="warning">No show</ToneBadge>;
  if (call.status === "cancelled")
    return <ToneBadge tone="muted">Cancelled</ToneBadge>;
  if (new Date(call.endsAt).getTime() <= now)
    return <ToneBadge tone="danger">Ended</ToneBadge>;
  if (new Date(call.startsAt).getTime() <= now)
    return <ToneBadge tone="ok">Happening now</ToneBadge>;
  return <ToneBadge tone="info">Booked</ToneBadge>;
}

export function TemperaturePill({ value }: { value: Temperature }) {
  return (
    <ToneBadge tone={TEMPERATURE_TONE[value]}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          TONE_FILL[TEMPERATURE_TONE[value]],
        )}
      />
      {TEMPERATURE_LABEL[value]}
    </ToneBadge>
  );
}

export const HEAT: Record<Temperature, string> = {
  cold: "bg-sky-400",
  warm: "bg-amber-500",
  hot: "bg-red-600",
};

export const ON_TINT =
  "border-transparent bg-white shadow-xs hover:bg-white hover:shadow-md aria-expanded:bg-white";

export const MEETING_TINT =
  "bg-[oklch(0.97_0.014_255)] dark:bg-[oklch(0.28_0.035_255)]";

const PLAIN = "bg-secondary text-foreground";
const GOOD = "bg-good-soft text-gd-green-ink";

const IDLE = "bg-[#87928c]";
const GOING = "bg-gd-green";

export const STAGE_DOT: Record<Stage, string> = {
  sourced: IDLE,
  request_sent: IDLE,
  connected: IDLE,
  messaged: IDLE,
  replied: GOING,
  meeting_booked: GOING,
  meeting_done: GOING,
  proposal_sent: GOING,
  won: GOING,
  lost: "bg-red-600",
  nurture: IDLE,
  dormant: IDLE,
};

export const STAGE_LOOK: Record<Stage, string> = {
  sourced: PLAIN,
  request_sent: PLAIN,
  connected: PLAIN,
  messaged: PLAIN,
  replied: GOOD,
  meeting_booked: GOOD,
  meeting_done: GOOD,
  proposal_sent: GOOD,
  won: GOOD,
  lost: "bg-bad-soft text-red-800",
  nurture: PLAIN,
  dormant: PLAIN,
};

export function Problem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertCircle />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function SubmitButton({
  pending,
  disabled,
  icon: Icon,
  form,
  className,
  children,
}: {
  pending: boolean;
  form?: string;
  disabled?: boolean;
  icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="submit"
      form={form}
      size="lg"
      disabled={pending || disabled}
      className={className}
    >
      {pending ? (
        <Spinner data-icon="inline-start" />
      ) : Icon ? (
        <Icon data-icon="inline-start" />
      ) : null}
      {children}
    </Button>
  );
}

export function Figure({
  value,
  label,
  good,
}: {
  value: number;
  label: string;
  good?: boolean;
}) {
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span
        className={cn(
          "text-xl leading-6 font-semibold tabular-nums",
          good && "text-gd-green-deep",
        )}
      >
        {value.toLocaleString("en-US")}
      </span>
      <span className="text-muted-foreground text-[13px] leading-[18px]">
        {label}
      </span>
    </span>
  );
}

export function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}

const PROFILE_COLORS = [
  {
    tile: "bg-sky-600",
    tint: "bg-sky-100/55 dark:bg-[oklch(0.28_0.035_235)]",
    hover: "hover:bg-sky-100 dark:hover:bg-[oklch(0.32_0.045_235)]",
  },
  {
    tile: "bg-violet-600",
    tint: "bg-violet-100/55 dark:bg-[oklch(0.28_0.035_293)]",
    hover: "hover:bg-violet-100 dark:hover:bg-[oklch(0.32_0.045_293)]",
  },
  {
    tile: "bg-teal-600",
    tint: "bg-[oklch(0.97_0.014_182)] dark:bg-[oklch(0.28_0.035_182)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_182)] dark:hover:bg-[oklch(0.32_0.045_182)]",
  },
  {
    tile: "bg-fuchsia-600",
    tint: "bg-[oklch(0.97_0.014_319)] dark:bg-[oklch(0.28_0.035_319)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_319)] dark:hover:bg-[oklch(0.32_0.045_319)]",
  },
  {
    tile: "bg-orange-600",
    tint: "bg-[oklch(0.97_0.014_62)] dark:bg-[oklch(0.28_0.035_62)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_62)] dark:hover:bg-[oklch(0.32_0.045_62)]",
  },
  {
    tile: "bg-indigo-600",
    tint: "bg-[oklch(0.97_0.014_272)] dark:bg-[oklch(0.28_0.035_272)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_272)] dark:hover:bg-[oklch(0.32_0.045_272)]",
  },
  {
    tile: "bg-lime-700",
    tint: "bg-[oklch(0.97_0.014_130)] dark:bg-[oklch(0.28_0.035_130)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_130)] dark:hover:bg-[oklch(0.32_0.045_130)]",
  },
  {
    tile: "bg-rose-600",
    tint: "bg-[oklch(0.97_0.014_12)] dark:bg-[oklch(0.28_0.035_12)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_12)] dark:hover:bg-[oklch(0.32_0.045_12)]",
  },
  {
    tile: "bg-cyan-700",
    tint: "bg-[oklch(0.97_0.014_212)] dark:bg-[oklch(0.28_0.035_212)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_212)] dark:hover:bg-[oklch(0.32_0.045_212)]",
  },
  {
    tile: "bg-yellow-600",
    tint: "bg-[oklch(0.97_0.014_95)] dark:bg-[oklch(0.28_0.035_95)]",
    hover:
      "hover:bg-[oklch(0.95_0.022_95)] dark:hover:bg-[oklch(0.32_0.045_95)]",
  },
] as const;

const colorOf = (color: number) =>
  PROFILE_COLORS[
    (Number.isInteger(color) ? Math.abs(color) : 0) % PROFILE_COLORS.length
  ];

export const profileTile = (color: number) => colorOf(color).tile;

export const profileTint = (color: number) => colorOf(color).tint;

export const profileRow = (color: number) =>
  `${colorOf(color).tint} ${colorOf(color).hover}`;

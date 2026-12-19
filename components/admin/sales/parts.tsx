import Link from "next/link";
import { Fragment } from "react";
import { AlertCircle, UserRound, Video, type LucideIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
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
  STAGE_LABEL,
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  type Stage,
  type Temperature,
} from "@/lib/sales/stages";
import { cn } from "@/lib/utils";

export const RING =
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function Crumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <Breadcrumb className="mb-2">
      <BreadcrumbList>
        {items.map((item, index) => (
          <Fragment key={item.label}>
            {index ? <BreadcrumbSeparator /> : null}
            <BreadcrumbItem className="min-w-0">
              {item.href ? (
                <BreadcrumbLink asChild>
                  <Link href={item.href}>{item.label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="truncate">
                  {item.label}
                </BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

const PAGE_KIND = {
  person: {
    icon: UserRound,
    look: "border-gd-green-edge/25 bg-gd-green/12",
    tile: "bg-gd-green-edge",
  },
  meeting: {
    icon: Video,
    look: "border-blue-800/25 bg-blue-600/12",
    tile: "bg-blue-700",
  },
} as const;

export type PageKind = keyof typeof PAGE_KIND;

export function KindHeader({
  kind,
  className,
  children,
}: {
  kind: PageKind;
  className?: string;
  children: React.ReactNode;
}) {
  const { icon: Icon, look, tile } = PAGE_KIND[kind];
  return (
    <header
      className={cn(
        "flex items-start gap-3.5 rounded-xl border p-4 sm:gap-4 sm:p-5",
        look,
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-11 shrink-0 place-items-center rounded-2xl text-white",
          tile,
        )}
      >
        <Icon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-6 gap-y-4">
        {children}
      </div>
    </header>
  );
}

export function SalesHeading({
  title,
  note,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {note}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}

export function LinkGroup({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; active: boolean }[];
}) {
  return (
    <ButtonGroup aria-label={label}>
      {items.map((item) => (
        <Button
          key={item.label}
          asChild
          variant={item.active ? "default" : "outline"}
          size="lg"
        >
          <Link
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            scroll={false}
          >
            {item.label}
          </Link>
        </Button>
      ))}
    </ButtonGroup>
  );
}

export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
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

const STAGE_TONE: Record<Stage, Tone> = {
  sourced: "muted",
  request_sent: "muted",
  connected: "muted",
  messaged: "muted",
  replied: "info",
  meeting_booked: "info",
  meeting_done: "info",
  proposal_sent: "warning",
  won: "ok",
  lost: "danger",
  nurture: "muted",
  dormant: "muted",
};

export function StagePill({ value, label }: { value: Stage; label?: string }) {
  return (
    <ToneBadge tone={STAGE_TONE[value]}>
      {label ?? STAGE_LABEL[value]}
    </ToneBadge>
  );
}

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

export function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 text-sm break-words whitespace-pre-wrap">
        {children}
      </dd>
    </div>
  );
}

export function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}

export function OutLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-gd-green-deep focus-visible:ring-ring/50 rounded break-words underline-offset-4 outline-none hover:underline focus-visible:ring-3"
    >
      {children}
    </a>
  );
}

const PROFILE_COLORS = [
  { tag: "border-sky-700/20 bg-sky-500/10 text-sky-950", tile: "bg-sky-600" },
  {
    tag: "border-violet-700/20 bg-violet-500/10 text-violet-950",
    tile: "bg-violet-600",
  },
  {
    tag: "border-teal-700/20 bg-teal-500/10 text-teal-950",
    tile: "bg-teal-600",
  },
  {
    tag: "border-fuchsia-700/20 bg-fuchsia-500/10 text-fuchsia-950",
    tile: "bg-fuchsia-600",
  },
  {
    tag: "border-orange-700/20 bg-orange-500/10 text-orange-950",
    tile: "bg-orange-600",
  },
  {
    tag: "border-indigo-700/20 bg-indigo-500/10 text-indigo-950",
    tile: "bg-indigo-600",
  },
  {
    tag: "border-lime-700/25 bg-lime-500/15 text-lime-950",
    tile: "bg-lime-700",
  },
  {
    tag: "border-rose-700/20 bg-rose-500/10 text-rose-950",
    tile: "bg-rose-600",
  },
  {
    tag: "border-cyan-700/20 bg-cyan-500/10 text-cyan-950",
    tile: "bg-cyan-700",
  },
  {
    tag: "border-yellow-700/25 bg-yellow-400/20 text-yellow-950",
    tile: "bg-yellow-600",
  },
] as const;

const colorOf = (color: number) =>
  PROFILE_COLORS[
    (Number.isInteger(color) ? Math.abs(color) : 0) % PROFILE_COLORS.length
  ];

export const profileTile = (color: number) => colorOf(color).tile;

export function ProfileBadge({
  name,
  color,
  count,
  className,
}: {
  name: string;
  color: number;
  count?: number;
  className?: string;
}) {
  const look = colorOf(color);
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-md border py-0.5 pr-2 pl-0.5 text-xs font-medium whitespace-nowrap",
        look.tag,
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-[4px] text-[9.5px] font-bold text-white uppercase",
          look.tile,
        )}
      >
        {name.trim().charAt(0) || "?"}
      </span>
      <span className="truncate">{name}</span>
      {count !== undefined ? (
        <span className="tabular-nums opacity-60">{count}</span>
      ) : null}
    </span>
  );
}

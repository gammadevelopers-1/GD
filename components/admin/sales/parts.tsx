import Link from "next/link";
import {
  AlertCircle,
  ChevronRight,
  Loader2,
  UserRound,
  Video,
} from "lucide-react";

import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { PANEL, TONE_FILL, type Tone } from "@/lib/admin-ui";
import {
  STAGE_LABEL,
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  type Stage,
  type Temperature,
} from "@/lib/sales/stages";
import { cn } from "@/lib/utils";

export function Crumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-2.5 flex flex-wrap items-center gap-1 text-[12px] text-black/50"
    >
      {items.map((item, index) => (
        <span key={item.label} className="flex min-w-0 items-center gap-1">
          {index ? (
            <ChevronRight className="size-3 shrink-0 text-black/30" />
          ) : null}
          {item.href ? (
            <Link
              href={item.href}
              className="focus-visible:ring-gd-green/40 rounded transition-colors hover:text-black focus-visible:ring-2 focus-visible:outline-none"
            >
              {item.label}
            </Link>
          ) : (
            <span className="truncate text-black/70" aria-current="page">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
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
        "flex items-start gap-3.5 rounded-[20px] border p-4 sm:gap-4 sm:p-5",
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
        <h1 className="font-display text-[1.75rem] leading-none font-semibold tracking-[-0.05em] text-[#14171a] sm:text-[2rem]">
          {title}
        </h1>
        {note}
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
  className,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "min-w-0 p-4 sm:p-5", className)}>
      {title ? (
        <div className="mb-3.5 flex min-h-7 items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold tracking-[-0.02em]">
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function TemperaturePill({ value }: { value: Temperature }) {
  return (
    <Pill tone={TEMPERATURE_TONE[value]}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          TONE_FILL[TEMPERATURE_TONE[value]],
        )}
      />
      {TEMPERATURE_LABEL[value]}
    </Pill>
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
  return <Pill tone={STAGE_TONE[value]}>{label ?? STAGE_LABEL[value]}</Pill>;
}

export function Problem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      role="alert"
      className={cn(
        "flex items-start gap-2 text-[12.5px] leading-5 text-red-700",
        className,
      )}
    >
      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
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
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="submit"
      form={form}
      variant="admin-cta"
      size="admin-lg"
      data-button-fill
      disabled={pending || disabled}
      className={cn("text-[13px]! font-semibold!", className)}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : Icon ? (
        <Icon className="size-4" />
      ) : null}
      <span className="button-fill-fx__label">{children}</span>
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
      <dt className="font-mono text-[10px] tracking-[0.14em] text-black/50 uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-[13px] leading-[1.6] break-words whitespace-pre-wrap text-black/80">
        {children}
      </dd>
    </div>
  );
}

export function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-[12.5px] text-black/50">{children}</p>;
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
      className="text-gd-green-deep focus-visible:ring-gd-green/40 rounded break-words underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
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
        "inline-flex max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-md border py-0.5 pr-2 pl-0.5 text-[11.5px] font-medium whitespace-nowrap",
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

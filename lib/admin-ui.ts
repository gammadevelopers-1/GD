export const FOCUS_RING =
  "focus-visible:ring-2 focus-visible:ring-gd-green/40 focus-visible:outline-none";

export const FOCUS_RING_DARK =
  "focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:outline-none";

export const TEXT_BODY = "text-foreground";

export const TEXT_META = "text-black/60";

export const TEXT_QUIET = "text-black/55";

export const ICON_QUIET = "text-black/55";

export const TEXT_DARK_BODY = "text-white";

export const TEXT_DARK_META = "text-white/80";

export const TEXT_DARK_QUIET = "text-white/65";

export const ICON_DARK_QUIET = "text-white/45";

export const PANEL =
  "rounded-[20px] border border-black/[0.07] bg-gd-panel transition-colors duration-200";

// A box that stands out from the page.
export const RAISED =
  "rounded-2xl border border-black/[0.09] shadow-[0_1px_2px_rgba(20,23,26,0.05),0_10px_28px_-12px_rgba(20,23,26,0.18)]";

export const CARD_HOVER =
  "transition duration-200 hover:-translate-y-0.5 hover:border-black/[0.12] hover:shadow-[0_18px_44px_rgba(20,23,26,0.07)]";

export const ROW_HOVER = "transition-colors duration-150 hover:bg-white/70";

export const ICON_BUTTON = `grid size-7 place-items-center rounded-lg border border-black/[0.1] bg-white text-black/55 transition duration-150 hover:bg-black/[0.05] hover:text-black active:scale-95 ${FOCUS_RING}`;

export const ICON_BUTTON_DANGER = `grid size-7 place-items-center rounded-lg border border-black/[0.1] bg-white text-black/55 transition duration-150 hover:bg-red-50 hover:text-red-700 active:scale-95 ${FOCUS_RING}`;

export const BUTTON_PRIMARY = `inline-flex items-center justify-center gap-2 rounded-lg bg-gd-panel-dark px-3.5 text-[13px] font-semibold text-white transition duration-200 hover:bg-black hover:shadow-[0_10px_24px_rgba(20,23,26,0.18)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 ${FOCUS_RING}`;

export const BUTTON_SECONDARY = `inline-flex items-center justify-center gap-2 rounded-lg border border-black/[0.1] bg-white px-3.5 text-[13px] font-medium text-black/65 transition duration-200 hover:border-black/25 hover:text-black active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 ${FOCUS_RING}`;

export const BUTTON_GHOST = `inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-black/55 transition duration-150 hover:bg-black/[0.045] hover:text-black active:scale-[0.98] ${FOCUS_RING}`;

export const BUTTON_DANGER = `inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition duration-200 hover:bg-red-700 hover:shadow-[0_8px_20px_rgba(220,38,38,0.25)] active:scale-[0.98] ${FOCUS_RING}`;

export const INPUT = `w-full rounded-lg border border-black/[0.09] bg-white px-3 text-[13px] outline-none transition duration-150 placeholder:text-black/50 hover:border-black/20 focus:border-black/35 focus-visible:ring-0`;

export const INPUT_DARK =
  "h-12 w-full rounded-xl border border-white/10 bg-white/[0.055] px-4 text-[15px] text-white transition outline-none placeholder:text-white/25 focus:border-brand/60 disabled:cursor-not-allowed disabled:opacity-40 autofill:bg-clip-padding autofill:caret-white autofill:shadow-[inset_0_0_0_60px_#15181b] autofill:[-webkit-text-fill-color:white]";

export const INPUT_SMALL = `rounded-lg border border-black/[0.09] bg-white px-2.5 text-xs outline-none transition duration-150 placeholder:text-black/50 hover:border-black/20 focus:border-black/35 focus-visible:ring-0`;

export const REVEAL_ON_HOVER =
  "opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100";

export const DASHED_ACTION = `flex w-full items-center justify-center gap-2 rounded-[20px] border border-dashed border-black/12 bg-white/40 px-4 py-4 text-xs font-semibold text-black/55 transition duration-200 hover:border-brand/60 hover:bg-brand/[0.06] hover:text-gd-green-deep active:scale-[0.995] ${FOCUS_RING}`;

export type Tone = "ok" | "warning" | "danger" | "info" | "muted";

export const TONE_SOFT: Record<Tone, string> = {
  ok: "border-gd-green-edge/30 bg-gd-green/14 text-gd-green-ink",
  warning: "border-amber-700/30 bg-amber-500/20 text-amber-900",
  danger: "border-red-700/30 bg-red-600/15 text-red-800",
  info: "border-blue-800/25 bg-blue-600/12 text-blue-900",
  muted: "border-black/10 bg-black/[0.04] text-black/60",
};

export const TONE_SOLID: Record<Tone, string> = {
  ok: "border-gd-green-edge bg-gd-green-edge text-white",
  warning: "border-amber-700 bg-amber-700 text-white",
  danger: "border-red-700 bg-red-700 text-white",
  info: "border-blue-800 bg-blue-800 text-white",
  muted: "border-black/45 bg-black/45 text-white",
};

export const TONE_INK: Record<Tone, string> = {
  ok: "text-gd-green-ink",
  warning: "text-amber-900",
  danger: "text-red-800",
  info: "text-blue-900",
  muted: "text-black/60",
};

export const TONE_FILL: Record<Tone, string> = {
  ok: "bg-gd-green",
  warning: "bg-amber-600",
  danger: "bg-red-700",
  info: "bg-blue-700",
  muted: "bg-black/25",
};

export const SIDEBAR_ITEM =
  "h-8 gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 max-md:h-11 max-md:text-sm data-active:bg-gd-green/14 data-active:font-medium data-active:text-gd-green-ink data-active:hover:bg-gd-green/20 data-active:hover:text-gd-green-ink group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0! [&_svg]:size-4";

/* Cancels the page padding so a screen can use the whole area. */
export const FULL_BLEED =
  "-mx-(--side) -mt-2 -mb-8 h-[calc(100dvh-var(--shell-top)-var(--chat-keyboard,0px))] sm:-mb-10 md:-mt-3";

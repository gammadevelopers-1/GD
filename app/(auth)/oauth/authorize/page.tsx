import { redirect } from "next/navigation";
import { AlertTriangle, Check } from "lucide-react";
import { BrandLogo } from "@/components/common/brand-logo";
import { getViewer } from "@/data/auth";
import { checkAuthorize, type AuthorizeParams } from "@/lib/mcp/authorize";
import { isLoopback } from "@/lib/mcp/oauth";
import { adminRpc } from "@/lib/supabase/admin";
import { answerApp } from "./actions";

// "Allow Claude to use your GD dashboard?" The page an app like Claude opens
// when someone connects it to GD.

export const metadata = { title: "Connect an app · GD", robots: { index: false } };
export const dynamic = "force-dynamic";

const KEYS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-[440px]">
        <BrandLogo tone="light" className="mb-10 h-[24px]" />
        {children}
      </div>
    </div>
  );
}

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <Card>
      <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] p-5">
        <div className="flex gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-200" />
          <div>
            <p className="text-sm font-medium text-amber-100">{title}</p>
            <p className="mt-1.5 text-sm leading-6 text-amber-100/55">{text}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const params: AuthorizeParams = {};
  for (const key of KEYS) {
    const value = raw[key];
    if (typeof value === "string") params[key] = value;
  }

  const checked = await checkAuthorize(params);
  if (!checked.ok) {
    if ("back" in checked) redirect(checked.back);
    return <Problem title="This link does not work" text={checked.show} />;
  }

  const viewer = await getViewer();
  if (!viewer) {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${query}`)}`);
  }

  const allowed = await adminRpc("app_mcp_may_connect", { person: viewer.id });
  if (!allowed.ok || allowed.data !== true) {
    return (
      <Problem
        title="Your account cannot connect apps yet"
        text={`You are signed in as ${viewer.email}. Connecting apps to GD is open to the Super Admin for now.`}
      />
    );
  }

  const app = checked.client.name || "This app";
  const returnHost = new URL(checked.params.redirect_uri).host;
  const onThisComputer = isLoopback(checked.params.redirect_uri);
  const can = [
    "See projects, tasks, task chats, links and file names",
    "Create tasks and change them (status, people, dates, description)",
    "Write in task chats and add links",
  ];

  return (
    <Card>
      <p className="text-brand font-mono text-[10px] tracking-[0.16em] uppercase">Connect an app</p>
      <h1 className="mt-3 text-[1.9rem] leading-tight font-semibold tracking-[-0.04em] text-white">
        Allow {app} to use your GD dashboard?
      </h1>
      <p className="mt-3 text-sm leading-6 text-white/45">
        It will act as <span className="text-white/80">{viewer.displayName ?? viewer.fullName}</span> ({viewer.email}),
        with exactly the access you have. Changes show in the task chats under your name.
      </p>

      <ul className="mt-7 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
        {can.map((line) => (
          <li key={line} className="flex gap-3 text-sm leading-6 text-white/75">
            <Check className="text-brand mt-1 size-4 shrink-0" />
            {line}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] leading-5 text-white/35">
        It cannot see keys or passwords, or delete anything. You will go back to{" "}
        <span className="text-white/60">{returnHost}</span>.
      </p>
      {onThisComputer ? (
        <p className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.06] px-4 py-3 text-[13px] leading-5 text-amber-100/70">
          This goes back to an app on this computer, like Claude Code. Allow it only if you just
          started connecting from there yourself.
        </p>
      ) : null}

      <form action={answerApp} className="mt-8 flex gap-3">
        {KEYS.map((key) =>
          checked.params[key] ? (
            <input key={key} type="hidden" name={key} value={checked.params[key]} />
          ) : null,
        )}
        <button
          type="submit"
          name="answer"
          value="deny"
          className="h-12 flex-1 rounded-xl border border-white/10 px-4 text-sm font-medium text-white/70 transition hover:border-white/20 hover:text-white"
        >
          Cancel
        </button>
        <button
          type="submit"
          name="answer"
          value="allow"
          className="bg-brand h-12 flex-1 rounded-xl px-4 text-sm font-semibold text-[#101512] shadow-[0_12px_35px_rgba(47,232,92,0.2)] transition hover:shadow-[0_18px_45px_rgba(47,232,92,0.3)]"
        >
          Allow
        </button>
      </form>
    </Card>
  );
}

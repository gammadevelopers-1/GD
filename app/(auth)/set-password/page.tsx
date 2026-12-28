import Link from "next/link";
import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { AuthCard, AuthTitle } from "@/components/auth/auth-card";
import { LinkSpentNotice } from "@/components/auth/link-spent-notice";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/config";
import { isUuid } from "@/lib/projects/validation";
import { cn } from "@/lib/utils";
import { projectLogoUrl } from "@/lib/work/resources";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = {
  title: "Set your password",
  robots: { index: false, follow: false },
};

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{
    token?: string;
    email?: string;
    id?: string;
    kind?: string;
    project?: string;
  }>;
}) {
  const { token, email, id, kind, project } = await searchParams;
  const isClient = kind === "client";
  const signInHref = isClient ? "/portal/sign-in" : "/login";
  const [alreadySet, card] = await Promise.all([
    passwordAlreadySet(id, isClient),
    isClient ? inviteCard(id, project) : null,
  ]);

  return (
    <AuthCard>
      <AuthTitle
        title={
          card?.firstName ? (
            <>
              Hi {card.firstName},
              <br />
              set your password
            </>
          ) : (
            "Set your password"
          )
        }
        note={
          isClient
            ? `${card?.project ?? "Your project"} opens right after this, and you stay signed in.`
            : "You will sign in with your work email and this password from now on."
        }
      >
        {card ? (
          <div className="mb-8 flex flex-col items-center gap-3">
            <ProjectLogo
              name={card.project}
              logo={card.logo}
              className={cn(
                "size-16 rounded-2xl text-2xl",
                card.darkLogo && "bg-white/10 ring-white/10",
              )}
            />
            <p className="max-w-full truncate text-lg font-semibold tracking-[-0.02em] text-white">
              {card.project}
            </p>
          </div>
        ) : null}
      </AuthTitle>

      {alreadySet ? (
        <LinkSpentNotice signInHref={signInHref} isClient={isClient} />
      ) : null}

      {token ? (
        <SetPasswordForm
          token={token}
          email={email ?? ""}
          locked={alreadySet}
          kind={isClient ? "client" : "member"}
          signInHref={signInHref}
        />
      ) : (
        <div className="mt-8 rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] p-5">
          <div className="flex gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-200" />
            <div>
              <p className="text-sm font-medium text-amber-100">
                This link is incomplete
              </p>
              <p className="mt-1.5 text-sm leading-6 text-amber-100/55">
                Open the link from your invitation email exactly as it was sent,
                or ask for a new one.
              </p>
            </div>
          </div>
        </div>
      )}

      <p className="mt-8 text-center text-sm text-white/50">
        Already set it up?{" "}
        <Link
          href={signInHref}
          className="text-white/70 transition hover:text-white"
        >
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

// Who is invited and to which project, so the page can greet them with it.
async function inviteCard(
  accountId: string | undefined,
  projectId: string | undefined,
) {
  if (!accountId || !isUuid(accountId) || !hasSupabaseConfig()) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("app_client_invite_card", {
      target: accountId,
      project: projectId && isUuid(projectId) ? projectId : null,
    })
    .maybeSingle();
  const row = data as Record<string, string | null> | null;
  if (!row?.project_name) return null;
  const darkLogo = projectLogoUrl(row.logo_dark_path);
  return {
    firstName: row.full_name?.trim().split(/\s+/)[0] ?? "",
    project: row.project_name,
    // This page is always dark.
    darkLogo,
    logo: darkLogo ?? projectLogoUrl(row.logo_path),
  };
}

async function passwordAlreadySet(
  accountId: string | undefined,
  isClient: boolean,
) {
  if (!accountId || !isUuid(accountId) || !hasSupabaseConfig()) return false;

  const supabase = await createClient();
  const { data } = await supabase.rpc(
    isClient ? "app_client_link_state" : "app_password_already_set",
    { target: accountId },
  );
  return data === true;
}

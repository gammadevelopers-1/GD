"use client";

import { useActionState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmailInput } from "@/components/ui/email-input";
import { INPUT_DARK } from "@/lib/admin-ui";
import { askForLink, type ForgotState } from "./actions";

const initialState: ForgotState = {};

export function ForgotForm() {
  const [state, action, pending] = useActionState(askForLink, initialState);

  if (state.sentTo)
    return (
      <div
        role="status"
        className="border-brand/20 bg-brand/[0.07] mt-8 rounded-2xl border p-5 text-sm leading-6 text-white/75"
      >
        If <b className="font-semibold text-white">{state.sentTo}</b> has an
        account, a link is on its way. It works for 24 hours. Check spam too.
      </div>
    );

  return (
    <form action={action} className="mt-8 space-y-5">
      <label className="block space-y-2">
        <span className="text-[13px] font-medium text-white/70">
          Work email
        </span>
        <EmailInput
          variant="bare"
          name="email"
          autoComplete="email"
          placeholder="you@gammadevelopers.ai"
          className={INPUT_DARK}
          required
          autoFocus
        />
      </label>

      {state.error ? (
        <p
          role="alert"
          className="rounded-xl bg-red-400/10 px-3.5 py-3 text-sm text-red-200"
        >
          {state.error}
        </p>
      ) : null}

      <Button
        variant="bare"
        size="none"
        type="submit"
        disabled={pending}
        data-button-fill
        className="button-fill-fx button-fill-fx--lift group bg-brand flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-[#101512] shadow-[0_12px_35px_rgba(47,232,92,0.2)] transition hover:shadow-[0_18px_45px_rgba(47,232,92,0.3)] disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="relative size-4 animate-spin" />
        ) : (
          <>
            <span className="button-fill-fx__label">Email me a link</span>
            <ArrowRight className="relative size-4 transition-transform group-hover:translate-x-0.5" />
          </>
        )}
      </Button>
    </form>
  );
}

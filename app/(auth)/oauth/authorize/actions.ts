"use server";

import { redirect } from "next/navigation";
import { getViewer } from "@/data/auth";
import { backTo, checkAuthorize, type AuthorizeParams } from "@/lib/mcp/authorize";
import { hashSecret, newSecret } from "@/lib/mcp/oauth";
import { adminRpc } from "@/lib/supabase/admin";

function paramsFrom(form: FormData): AuthorizeParams {
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" && value ? value : undefined;
  };
  return {
    response_type: read("response_type"),
    client_id: read("client_id"),
    redirect_uri: read("redirect_uri"),
    code_challenge: read("code_challenge"),
    code_challenge_method: read("code_challenge_method"),
    state: read("state"),
    scope: read("scope"),
    resource: read("resource"),
  };
}

export async function answerApp(form: FormData) {
  const checked = await checkAuthorize(paramsFrom(form));
  if (!checked.ok) {
    if ("back" in checked) redirect(checked.back);
    redirect("/dashboard");
  }
  const { params } = checked;

  if (form.get("answer") !== "allow") {
    redirect(backTo(params.redirect_uri, { error: "access_denied", state: params.state }));
  }

  const viewer = await getViewer();
  if (!viewer) redirect("/login?reason=access");

  const code = newSecret();
  const made = await adminRpc("app_mcp_code_create", {
    code: hashSecret(code),
    client: checked.client.id,
    person: viewer.id,
    redirect: params.redirect_uri,
    challenge: params.code_challenge,
    wanted_resource: params.resource ?? null,
    wanted_scope: params.scope ?? null,
  });
  if (!made.ok) {
    redirect(
      backTo(params.redirect_uri, {
        error: "access_denied",
        error_description: made.message,
        state: params.state,
      }),
    );
  }
  redirect(backTo(params.redirect_uri, { code, state: params.state }));
}

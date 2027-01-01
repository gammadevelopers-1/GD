import "server-only";

type AdminConfig = { url: string; key: string };

function config(): AdminConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export function adminConfigured() {
  return config() !== null;
}

async function call(
  path: string,
  init: { method: string; body?: unknown; actor?: string | null },
): Promise<{ ok: true; data: unknown } | { ok: false; message: string }> {
  const settings = config();
  if (!settings) {
    return {
      ok: false,
      message:
        "SUPABASE_SECRET_KEY is not set, so client accounts cannot be created.",
    };
  }

  try {
    const response = await fetch(`${settings.url}${path}`, {
      method: init.method,
      headers: {
        apikey: settings.key,
        Authorization: `Bearer ${settings.key}`,
        "Content-Type": "application/json",
        // The activity log names this person for changes the server makes
        // on their behalf (see private.log_actor).
        ...(init.actor ? { "x-gd-actor": init.actor } : null),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const message =
        (data as { msg?: string; message?: string } | null)?.msg ??
        (data as { message?: string } | null)?.message ??
        `Auth returned ${response.status}.`;
      return { ok: false, message };
    }

    return { ok: true, data };
  } catch {
    return { ok: false, message: "The auth service could not be reached." };
  }
}

export async function adminRpc(
  fn: string,
  args: Record<string, unknown>,
  actor?: string | null,
): Promise<{ ok: true; data: unknown } | { ok: false; message: string }> {
  return call(`/rest/v1/rpc/${fn}`, { method: "POST", body: args, actor });
}

export async function createClientAuthUser(input: {
  email: string;
  fullName: string;
  password: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const result = await call("/auth/v1/admin/users", {
    method: "POST",
    body: {
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: { role: "client" },
      user_metadata: { full_name: input.fullName },
    },
  });

  if (!result.ok) return result;

  const id = (result.data as { id?: string } | null)?.id;
  if (!id) return { ok: false, message: "Auth did not return an account id." };
  return { ok: true, id };
}

export async function createInternalAuthUser(input: {
  email: string;
  fullName: string;
  role: "owner" | "member" | "finance";
  password: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const result = await call("/auth/v1/admin/users", {
    method: "POST",
    body: {
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: { role: input.role },
      user_metadata: { full_name: input.fullName },
    },
  });

  if (!result.ok) return result;

  const id = (result.data as { id?: string } | null)?.id;
  if (!id) return { ok: false, message: "Auth did not return an account id." };
  return { ok: true, id };
}

export async function generatePasswordToken(
  email: string,
): Promise<{ ok: true; token: string } | { ok: false; message: string }> {
  const result = await call("/auth/v1/admin/generate_link", {
    method: "POST",
    body: { type: "recovery", email },
  });

  if (!result.ok) return result;

  const payload = result.data as {
    hashed_token?: string;
    properties?: { hashed_token?: string };
  } | null;
  const token = payload?.hashed_token ?? payload?.properties?.hashed_token;

  if (!token) {
    return { ok: false, message: "Auth did not return a set-password token." };
  }
  return { ok: true, token };
}

export async function setAuthPassword(
  userId: string,
  password: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await call(`/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    body: { password },
  });
  return result.ok ? { ok: true } : result;
}

export async function setAuthEmail(
  userId: string,
  email: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await call(`/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    body: { email, email_confirm: true },
  });
  return result.ok ? { ok: true } : result;
}

export async function deleteAuthUser(userId: string) {
  await call(`/auth/v1/admin/users/${userId}`, { method: "DELETE" });
}

export async function signStoragePaths(
  bucket: string,
  paths: string[],
  expiresIn = 60 * 60,
): Promise<Record<string, string>> {
  const settings = config();
  if (!settings || !paths.length) return {};

  const result = await call(`/storage/v1/object/sign/${bucket}`, {
    method: "POST",
    body: { expiresIn, paths },
  });

  if (!result.ok || !Array.isArray(result.data)) return {};

  const signed: Record<string, string> = {};
  for (const entry of result.data as Array<{
    path?: string | null;
    signedURL?: string | null;
  }>) {
    if (entry?.path && entry.signedURL) {
      signed[entry.path] = `${settings.url}/storage/v1${entry.signedURL}`;
    }
  }
  return signed;
}

// Puts one file in a bucket as the server. Never replaces a file already there.
export async function uploadStorageObject(
  bucket: string,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<boolean> {
  const settings = config();
  if (!settings) return false;
  try {
    const response = await fetch(
      `${settings.url}/storage/v1/object/${bucket}/${path}`,
      {
        method: "POST",
        headers: {
          apikey: settings.key,
          Authorization: `Bearer ${settings.key}`,
          "Content-Type": contentType,
          "x-upsert": "false",
        },
        body: Buffer.from(bytes),
      },
    );
    if (!response.ok) {
      console.error(
        "[storage] upload",
        response.status,
        (await response.text()).slice(0, 200),
      );
    }
    return response.ok;
  } catch {
    return false;
  }
}

// A line in the activity log for something sensitive someone opened.
export async function noteActivity(input: {
  actor: string;
  action?: string;
  area: string;
  table: string;
  entityId: string;
  label: string;
  details?: Record<string, unknown>;
}) {
  await call("/rest/v1/rpc/app_activity_note", {
    method: "POST",
    body: {
      payload: {
        actor: input.actor,
        action: input.action ?? "opened",
        area: input.area,
        table: input.table,
        entityId: input.entityId,
        label: input.label,
        details: input.details ?? {},
      },
    },
  }).catch(() => null);
}

// A link the browser can PUT one file to, once, without signing in.
export async function signUploadPath(
  bucket: string,
  path: string,
): Promise<string | null> {
  const settings = config();
  if (!settings) return null;
  const result = await call(`/storage/v1/object/upload/sign/${bucket}/${path}`, {
    method: "POST",
    body: {},
  });
  const url = result.ok ? (result.data as { url?: string } | null)?.url : null;
  return url ? `${settings.url}/storage/v1${url}` : null;
}

// Reads one file as the server, refusing anything larger than maxBytes.
export async function downloadStorageObject(
  bucket: string,
  path: string,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const settings = config();
  if (!settings) return null;
  try {
    const response = await fetch(
      `${settings.url}/storage/v1/object/${bucket}/${path}`,
      {
        headers: {
          apikey: settings.key,
          Authorization: `Bearer ${settings.key}`,
        },
        cache: "no-store",
      },
    );
    if (!response.ok) return null;
    if (Number(response.headers.get("content-length") ?? 0) > maxBytes)
      return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.byteLength > maxBytes ? null : bytes;
  } catch {
    return null;
  }
}

// Files in one folder of a bucket, oldest first.
export async function listStorageFolder(
  bucket: string,
  prefix: string,
  limit = 100,
): Promise<{ name: string; createdAt: string }[]> {
  const result = await call(`/storage/v1/object/list/${bucket}`, {
    method: "POST",
    body: {
      prefix,
      limit,
      offset: 0,
      sortBy: { column: "created_at", order: "asc" },
    },
  });
  if (!result.ok || !Array.isArray(result.data)) return [];
  return (result.data as { name?: string; created_at?: string }[]).flatMap(
    (entry) =>
      entry.name && entry.created_at
        ? [{ name: entry.name, createdAt: entry.created_at }]
        : [],
  );
}

export async function removeStoragePaths(bucket: string, paths: string[]) {
  if (!paths.length) return;
  const result = await call(`/storage/v1/object/${bucket}`, {
    method: "DELETE",
    body: { prefixes: paths },
  });
  if (!result.ok) console.error("[storage] remove", result.message);
}

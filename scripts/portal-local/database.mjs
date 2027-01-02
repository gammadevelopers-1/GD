import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const ROOT = new URL("../../", import.meta.url);
const MIGRATIONS = new URL("supabase/migrations/", ROOT);
export const JWT_SECRET = "local-only-secret-local-only-secret";

const POSTGREST = "v16.8";
const BUILDS = {
  "linux-x64": [
    "linux-static-x86-64",
    "b71a3d14938c9539d04080d14ecfb21bf2ee010feb8f20261abd38eabcaf2fac",
  ],
  "linux-arm64": [
    "linux-static-aarch64",
    "1503b44f19e306e1419360db2c3ad2cf114f4b5bab64b269b87ed1e9b7ee3d38",
  ],
  "darwin-arm64": [
    "macos-aarch64",
    "44d414776e6f3f2ee0082557e7bfbc63fbebe258431a6de6a71d4d010033bcad",
  ],
  "darwin-x64": [
    "macos-x86-64",
    "0fbb5c8aa4f39a531be85774ef29eaafa1b21c600f2262e234ffbfdb4b36a1e0",
  ],
};

const base64url = (value) => Buffer.from(value).toString("base64url");

export function signJwt(claims, seconds = 60 * 60 * 24 * 365) {
  const now = Math.floor(Date.now() / 1000);
  const head = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(
    JSON.stringify({ iat: now, exp: now + seconds, ...claims }),
  );
  const sum = createHmac("sha256", JWT_SECRET)
    .update(`${head}.${body}`)
    .digest("base64url");
  return `${head}.${body}.${sum}`;
}

export function readJwt(token) {
  const [head, body, sum] = String(token ?? "").split(".");
  const expected = createHmac("sha256", JWT_SECRET)
    .update(`${head}.${body}`)
    .digest("base64url");
  if (!sum || sum !== expected) return null;
  const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  return claims.exp * 1000 > Date.now() ? claims : null;
}

const GHULAM = "55bc86b6-6a7e-4a42-9b33-e7bd7e37f8e4";

export async function openPortalDb(dataDir) {
  const db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
  const { rows } = await db.query("select to_regnamespace('dev') as found");
  const fresh = !rows[0].found;
  if (fresh)
    await db.exec(
      readFileSync(new URL("bootstrap.sql", import.meta.url), "utf8"),
    );

  // Live has pg_cron for timed jobs. Here they are only written down, never run.
  await db.exec(`
    create schema if not exists cron;
    create table if not exists cron.job (jobname text primary key, schedule text, command text);
    create or replace function cron.schedule(a text, b text, c text) returns bigint language sql as
      $$ insert into cron.job values (a, b, c)
         on conflict (jobname) do update set schedule = b, command = c returning 1::bigint $$;
    create or replace function cron.unschedule(a text) returns boolean language sql as
      $$ delete from cron.job where jobname = a returning true $$;
    revoke all on schema cron from public;
  `);

  const done = new Set(
    (await db.query("select name from dev.applied")).rows.map(
      (row) => row.name,
    ),
  );
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (!file.endsWith(".sql") || done.has(file)) continue;
    // This one names Ghulam's live account, which is not here.
    const needsGhulam = file.startsWith("202701010005");
    try {
      if (needsGhulam)
        await db.query(
          "insert into auth.users (id, email) values ($1, 'live@gamma.test')",
          [GHULAM],
        );
      await db.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
      if (needsGhulam)
        for (const table of ["public.app_profiles", "auth.users"])
          await db.query(`delete from ${table} where id = $1`, [GHULAM]);
      await db.query("insert into dev.applied (name) values ($1)", [file]);
    } catch (error) {
      throw new Error(`${file}: ${error.message}`, { cause: error });
    }
  }
  // Live has Supabase Vault for keys. Here a plain copy stands in for it.
  await db.exec(`
    create schema if not exists vault;
    create table if not exists vault.secrets (id uuid primary key default gen_random_uuid(), secret text);
    create or replace view vault.decrypted_secrets as
      select id, secret as decrypted_secret from vault.secrets;
    create or replace function vault.create_secret(a text, b text, c text) returns uuid language sql as
      $$ insert into vault.secrets (secret) values (a) returning id $$;
    create or replace function vault.update_secret(i uuid, a text, b text, c text) returns void language sql as
      $$ update vault.secrets set secret = a where id = i $$;
    revoke all on schema vault from public;
  `);
  await db.exec(`
    create or replace function dev.close_session(target uuid) returns void
    language sql security definer set search_path = '' as $$
      delete from auth.sessions where id = target
    $$;
    revoke all on function dev.close_session(uuid) from public;
    grant execute on function dev.close_session(uuid) to service_role;

    create or replace function dev.find_account(address text) returns jsonb
    language sql security definer set search_path = '' as $$
      select to_jsonb(u) - 'encrypted_password' from auth.users u where u.email = lower(address)
    $$;
    create or replace function dev.set_password(target uuid, secret text) returns void
    language sql security definer set search_path = '' as $$
      update auth.users set encrypted_password = extensions.crypt(secret, extensions.gen_salt('bf', 6))
      where id = target
    $$;
    create or replace function dev.set_email(target uuid, address text) returns void
    language sql security definer set search_path = '' as $$
      update auth.users set email = lower(address) where id = target
    $$;
    create or replace function dev.drop_account(target uuid) returns void
    language sql security definer set search_path = '' as $$
      delete from auth.users where id = target
    $$;
    revoke all on function dev.find_account(text), dev.set_password(uuid, text), dev.set_email(uuid, text), dev.drop_account(uuid) from public;
    grant execute on function dev.find_account(text), dev.set_password(uuid, text), dev.set_email(uuid, text), dev.drop_account(uuid) to service_role;
  `);
  return { db, fresh };
}

async function postgrestBinary(folder) {
  const binary = `${folder}/postgrest-${POSTGREST}`;
  if (existsSync(binary)) return binary;

  const build = BUILDS[`${process.platform}-${process.arch}`];
  if (!build)
    throw new Error(
      `No local API server for ${process.platform} ${process.arch}.`,
    );
  const [name, hash] = build;
  console.log(
    "Getting the local API server (about 5 MB, only the first time)...",
  );
  const response = await fetch(
    `https://github.com/PostgREST/postgrest/releases/download/${POSTGREST}/postgrest-${POSTGREST}-${name}.tar.xz`,
  );
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(archive).digest("hex") !== hash)
    throw new Error("The downloaded API server does not match its checksum.");

  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/postgrest.tar.xz`, archive);
  execFileSync("tar", ["-xJf", `${folder}/postgrest.tar.xz`, "-C", folder]);
  execFileSync("mv", [`${folder}/postgrest`, binary]);
  chmodSync(binary, 0o755);
  return binary;
}

export async function serveRest(db, { folder, databasePort, restPort }) {
  const binary = await postgrestBinary(folder);
  const socket = new PGLiteSocketServer({
    db,
    port: databasePort,
    host: "127.0.0.1",
    maxConnections: 10,
  });
  await socket.start();

  const server = spawn(binary, [], {
    env: {
      PGRST_DB_URI: `postgres://postgres:postgres@127.0.0.1:${databasePort}/postgres?sslmode=disable`,
      PGRST_DB_SCHEMAS: "public,dev",
      PGRST_DB_EXTRA_SEARCH_PATH: "public,extensions",
      PGRST_DB_ANON_ROLE: "anon",
      PGRST_DB_POOL: "1",
      PGRST_DB_CHANNEL_ENABLED: "false",
      PGRST_DB_PREPARED_STATEMENTS: "false",
      PGRST_DB_MAX_ROWS: "1000",
      PGRST_JWT_SECRET: JWT_SECRET,
      PGRST_SERVER_HOST: "127.0.0.1",
      PGRST_SERVER_PORT: String(restPort),
      PGRST_LOG_LEVEL: "error",
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let log = "";
  server.stderr.on("data", (chunk) => {
    log = (log + chunk).slice(-4000);
  });

  for (let tries = 0; tries < 100; tries += 1) {
    const up = await fetch(`http://127.0.0.1:${restPort}/`)
      .then((response) => response.ok)
      .catch(() => false);
    if (up)
      return {
        stop: async () => {
          server.kill();
          await socket.stop();
        },
      };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error(`The local API server did not start.\n${log}`);
}

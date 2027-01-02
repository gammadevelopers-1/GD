#!/usr/bin/env node

import { spawn } from "node:child_process";
import { connect } from "node:net";
import { parseEnv } from "node:util";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";

import { openPortalDb, serveRest } from "./portal-local/database.mjs";
import {
  PUBLISHABLE_KEY,
  SECRET_KEY,
  startGateway,
} from "./portal-local/gateway.mjs";
import { newPushKey } from "./push-key.mjs";

const PORT = Number(process.env.PORTAL_DEV_PORT ?? 54329);
const SITE_PORT = Number(process.env.PORT ?? 3000);
const realGoogle = process.argv.includes("--google");
const FOLDER =
  process.env.PORTAL_DEV_FOLDER ??
  (realGoogle ? ".portal-dev/real-google" : ".portal-dev");
const serverOnly = process.argv.includes("--server-only");

const ACCOUNTS = [
  ["d0f00000-0000-4000-8000-000000000001", "ghulam@gamma.test", "Ghulam Demo"],
  ["d0f00000-0000-4000-8000-000000000002", "arslan@gamma.test", "Arslan Demo"],
  ["d0f00000-0000-4000-8000-000000000003", "member@gamma.test", "Other Member"],
];
export const PASSWORD = "Demo-12345678";

const env = existsSync(".env.local")
  ? parseEnv(readFileSync(".env.local", "utf8"))
  : {};
const realTo = (env.PORTAL_REAL_EMAIL_TO ?? "")
  .toLowerCase()
  .split(/[\s,]+/)
  .filter(Boolean);
const realEmail =
  realTo.length && env.RESEND_API_KEY && env.NOTIFICATIONS_FROM
    ? { key: env.RESEND_API_KEY, from: env.NOTIFICATIONS_FROM, to: realTo }
    : null;

if (realGoogle) {
  const keys = existsSync(".env.local")
    ? readFileSync(".env.local", "utf8")
    : "";
  const missing = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"].filter(
    (name) => !new RegExp(`^${name}=["']?[^\\s"']`, "m").test(keys),
  );
  if (missing.length) {
    console.error(`Add ${missing.join(" and ")} to .env.local first.`);
    process.exit(1);
  }
}

const running = await new Promise((resolve) => {
  const probe = connect(PORT, "127.0.0.1");
  probe.once("connect", () => {
    probe.destroy();
    resolve(true);
  });
  probe.once("error", () => resolve(false));
});
if (running) {
  console.error(
    "The local portal is already running. Stop it first with Ctrl+C in its own window.",
  );
  process.exit(1);
}

if (process.argv.includes("--reset")) {
  for (const part of ["db", "files", "outbox", "google.json"])
    rmSync(`${FOLDER}/${part}`, { recursive: true, force: true });
  console.log("Local data cleared.");
}
mkdirSync(FOLDER, { recursive: true });

const pushFile = `${FOLDER}/push-key`;
if (!existsSync(pushFile))
  writeFileSync(pushFile, newPushKey(), { mode: 0o600 });

console.log("Starting the local database...");
const { db, fresh } = await openPortalDb(`${FOLDER}/db`);
if (fresh) {
  for (const [id, email, name] of ACCOUNTS)
    await db.query("select dev.add_account($1)", [
      JSON.stringify({
        id,
        email,
        password: PASSWORD,
        app_metadata: { role: email.startsWith("ghulam") ? "owner" : "member" },
        user_metadata: { full_name: name },
      }),
    ]);
  if (realGoogle) {
    await db.query("update public.app_sales_settings set host_id = $1", [
      ACCOUNTS[0][0],
    ]);
    await db.query(
      "update public.app_profiles set sales_access = true, sales_setup = true where id = $1",
      [ACCOUNTS[1][0]],
    );
  } else {
    await db.exec(
      readFileSync(
        new URL("../supabase/demo-sales.sql", import.meta.url),
        "utf8",
      ),
    );
  }
}

// Ghulam Demo gets the hiring alerts and reads the activity log, like live.
await db.exec(`
  insert into private.hiring_watchers (profile_id)
  select id from public.app_profiles where id = '${ACCOUNTS[0][0]}' on conflict do nothing;
  insert into private.log_readers (profile_id)
  select id from public.app_profiles where id = '${ACCOUNTS[0][0]}' on conflict do nothing;
`);

const rest = await serveRest(db, {
  folder: FOLDER,
  databasePort: PORT + 1,
  restPort: PORT + 2,
});
const gateway = await startGateway({
  port: PORT,
  restPort: PORT + 2,
  folder: FOLDER,
  realEmail,
});

console.log(`
Sign in at   http://localhost:${SITE_PORT}/login
  Ghulam     ghulam@gamma.test    ${PASSWORD}
  Arslan     arslan@gamma.test    ${PASSWORD}
  No sales   member@gamma.test    ${PASSWORD}

Emails       http://localhost:${PORT}/outbox
${realEmail ? `  Really sent to ${realEmail.to.join(", ")}\n` : ""}Calendar     ${realGoogle ? "the real Google Calendar, with no made up leads" : `http://localhost:${PORT}/google`}
`);

const siteCommand = ["next", "dev", "-p", String(SITE_PORT)];
if (realGoogle) siteCommand.push("-H", "127.0.0.1");

const fakeGoogle = {
  GOOGLE_CLIENT_ID: "local",
  GOOGLE_CLIENT_SECRET: "local",
  GOOGLE_API_BASE_URL: `http://localhost:${PORT}/google`,
};

const site = serverOnly
  ? null
  : spawn("npx", siteCommand, {
      stdio: "inherit",
      env: {
        ...process.env,
        NEXT_PUBLIC_SITE_URL: `http://localhost:${SITE_PORT}`,
        NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${PORT}`,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
        SUPABASE_SECRET_KEY: SECRET_KEY,
        RESEND_BASE_URL: `http://localhost:${PORT}`,
        RESEND_API_KEY: "local",
        NOTIFICATIONS_FROM: "Gamma Developers <meetings@gamma.test>",
        NOTIFICATIONS_CRON_SECRET: "local-cron-secret",
        PUSH_PRIVATE_KEY: readFileSync(pushFile, "utf8"),
        CREDENTIAL_ENCRYPTION_KEYS: JSON.stringify({
          1: Buffer.alloc(32, "local").toString("base64"),
        }),
        ...(realGoogle ? null : fakeGoogle),
      },
    });

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  site?.kill();
  gateway.close();
  await rest.stop();
  await db.close();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
site?.on("exit", stop);

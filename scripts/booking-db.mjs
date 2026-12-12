import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";

const MIGRATION = new URL(
  "../supabase/migrations/202612120001_meeting_booking.sql",
  import.meta.url,
);

export async function openBookingDb(dataDir) {
  const db = await PGlite.create(dataDir);
  await db.exec(`
    do $$ begin
      create role anon; create role authenticated; create role service_role;
    exception when duplicate_object then null; end $$;
  `);
  await db.exec(readFileSync(MIGRATION, "utf8"));
  return db;
}

export async function callRpc(db, fn, args) {
  const found = await db.query(
    `select p.proargnames as names, p.proargtypes::regtype[]::text[] as types
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = $1`,
    [fn],
  );
  if (!found.rows.length)
    throw new Error(`Could not find the function public.${fn}`);

  const { names, types } = found.rows[0];
  const keys = Object.keys(args);
  const values = keys.map((key) =>
    args[key] !== null && typeof args[key] === "object"
      ? JSON.stringify(args[key])
      : args[key],
  );
  const list = keys.map(
    (key, i) => `"${key}" => $${i + 1}::${types[(names ?? []).indexOf(key)]}`,
  );
  const result = await db.query(
    `select to_jsonb(public.${fn}(${list.join(", ")})) as out`,
    values,
  );
  return result.rows[0]?.out ?? null;
}

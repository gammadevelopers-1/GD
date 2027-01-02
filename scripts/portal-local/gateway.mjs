import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { dirname } from "node:path";

import { readJwt, signJwt } from "./database.mjs";
import { fakeGoogle } from "./google.mjs";

export const PUBLISHABLE_KEY = "local-publishable-key";
export const SECRET_KEY = "local-secret-key";

const HOUR = 3600;
const escape = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function bearer(request) {
  const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
  if (token === SECRET_KEY || request.headers.apikey === SECRET_KEY)
    return signJwt({ role: "service_role" });
  if (!token || token === PUBLISHABLE_KEY) return signJwt({ role: "anon" });
  return token;
}

const publicUser = (row) => ({
  id: row.id,
  aud: "authenticated",
  role: "authenticated",
  email: row.email,
  email_confirmed_at: row.email_confirmed_at,
  app_metadata: row.raw_app_meta_data,
  user_metadata: row.raw_user_meta_data,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

// realEmail: { key, from, to } sends the mail for real, only to the addresses in "to".
export function startGateway({ port, restPort, folder, realEmail = null }) {
  const outbox = `${folder}/outbox`;
  const files = `${folder}/files`;
  mkdirSync(outbox, { recursive: true });
  // Emails through the pretend mailbox reach the test inboxes too.
  const google = fakeGoogle(
    `${folder}/google.json`,
    port,
    ({ from, to, subject, text, html, mailbox }) =>
      void deliver({ from, to: [to], subject, text, html, reply_to: mailbox }),
  );
  const keepMail = (mail) => {
    const id = String(Date.now()) + Math.random().toString(16).slice(2, 6);
    writeFileSync(`${outbox}/${id}.json`, JSON.stringify(mail, null, 2));
    return id;
  };
  const rest = `http://127.0.0.1:${restPort}`;

  async function dev(fn, args, token = signJwt({ role: "service_role" })) {
    const response = await fetch(`${rest}/rpc/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Profile": "dev",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw new Error(data?.message ?? "Not allowed");
    return data;
  }

  async function session(user, sid) {
    const row = publicUser(user);
    return {
      access_token: signJwt(
        {
          sub: row.id,
          aud: "authenticated",
          role: "authenticated",
          email: row.email,
          session_id: sid,
          app_metadata: row.app_metadata,
          user_metadata: row.user_metadata,
        },
        12 * HOUR,
      ),
      token_type: "bearer",
      expires_in: 12 * HOUR,
      expires_at: Math.floor(Date.now() / 1000) + 12 * HOUR,
      refresh_token: signJwt({ sub: row.id, sid, refresh: true }),
      user: row,
    };
  }

  const links = new Map();
  const isServer = (request) => request.headers.apikey === SECRET_KEY;

  async function auth(request, path, query, raw) {
    const body = raw.length ? JSON.parse(raw.toString("utf8")) : {};
    if (path === "/token" && query.get("grant_type") === "password") {
      const user = await dev("sign_in", {
        address: body.email,
        secret: body.password,
      });
      if (!user)
        return { status: 400, json: { msg: "Invalid login credentials" } };
      const sid = await dev("open_session", {
        target: user.id,
        agent: String(request.headers["user-agent"] ?? ""),
      });
      return { json: await session(user, sid) };
    }
    if (path === "/token") {
      const claims = readJwt(body.refresh_token);
      const user = claims && (await dev("account", { target: claims.sub }));
      return user
        ? { json: await session(user, claims.sid) }
        : { status: 400, json: { msg: "Signed out" } };
    }
    if (path === "/user") {
      const claims = readJwt(bearer(request));
      const user =
        claims?.sub && (await dev("account", { target: claims.sub }));
      if (user && request.method === "PUT" && body.password)
        await dev("set_password", { target: user.id, secret: body.password });
      return user
        ? { json: publicUser(user) }
        : { status: 401, json: { msg: "Signed out" } };
    }
    if (path === "/logout") {
      const claims = readJwt(bearer(request));
      if (claims?.session_id)
        await dev("close_session", { target: claims.session_id });
      return { status: 204 };
    }
    if (path === "/verify") {
      const link = links.get(body.token_hash);
      links.delete(body.token_hash);
      const user =
        link?.until > Date.now() && (await dev("account", { target: link.id }));
      if (!user) return { status: 403, json: { msg: "Link expired" } };
      const sid = await dev("open_session", {
        target: user.id,
        agent: String(request.headers["user-agent"] ?? ""),
      });
      return { json: await session(user, sid) };
    }
    if (path.startsWith("/admin/") && !isServer(request))
      return { status: 401, json: { msg: "Not allowed" } };
    if (path === "/admin/generate_link") {
      const user = await dev("find_account", { address: body.email });
      if (!user) return { status: 404, json: { msg: "User not found" } };
      const token = randomBytes(24).toString("hex");
      links.set(token, { id: user.id, until: Date.now() + 24 * HOUR * 1000 });
      return { json: { ...publicUser(user), hashed_token: token } };
    }
    const one = /^\/admin\/users\/([\w-]+)$/.exec(path);
    if (one && request.method === "DELETE") {
      await dev("drop_account", { target: one[1] });
      return { json: {} };
    }
    if (one && request.method === "PUT") {
      if (body.password)
        await dev("set_password", { target: one[1], secret: body.password });
      if (body.email)
        await dev("set_email", { target: one[1], address: body.email });
      return { json: publicUser(await dev("account", { target: one[1] })) };
    }
    if (path === "/admin/users" && request.method === "POST")
      return { json: publicUser(await dev("add_account", { payload: body })) };
    return { status: 404, json: { msg: "Not part of the local portal." } };
  }

  async function storage(request, path, query, raw) {
    const token = bearer(request);
    const keep = (bucket, name, bytes, type) => {
      const file = `${files}/${bucket}/${name}`;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      writeFileSync(`${file}.type`, type || "application/octet-stream");
    };
    const sign = (bucket, name) =>
      `/object/sign/${bucket}/${name}?token=${signJwt({ file: `${bucket}/${name}` }, HOUR)}`;

    const upload = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (upload) {
      const [, bucket, name] = upload;
      const place = `${bucket}/${name}`;
      if (request.method === "POST") {
        await dev("put_object", { bucket, path: name }, token);
        return {
          json: {
            url: `/object/upload/sign/${place}?token=${signJwt({ upload: place }, HOUR)}`,
          },
        };
      }
      if (readJwt(query.get("token"))?.upload !== place)
        return { status: 403, json: { message: "Bad token" } };
      const type = request.headers["content-type"] ?? "";
      if (type.startsWith("multipart/")) {
        const form = await new Response(raw, {
          headers: { "content-type": type },
        }).formData();
        const file = [...form.values()].find((item) => item instanceof Blob);
        keep(bucket, name, Buffer.from(await file.arrayBuffer()), file.type);
      } else keep(bucket, name, raw, type);
      return { json: { Key: place } };
    }

    const signed = /^\/object\/sign\/([^/]+)(?:\/(.+))?$/.exec(path);
    if (signed && request.method === "GET") {
      const place = `${signed[1]}/${signed[2]}`;
      const file = `${files}/${place}`;
      if (readJwt(query.get("token"))?.file !== place || !existsSync(file))
        return { status: 404, json: { message: "Not found" } };
      return {
        bytes: readFileSync(file),
        type: readFileSync(`${file}.type`, "utf8"),
        name: query.get("download"),
      };
    }
    if (signed) {
      const wanted = signed[2]
        ? [signed[2]]
        : JSON.parse(raw.toString("utf8")).paths;
      const seen = await dev(
        "seen",
        { bucket: signed[1], paths: wanted },
        token,
      );
      if (signed[2])
        return seen.length
          ? { json: { signedURL: sign(signed[1], signed[2]) } }
          : { status: 404, json: { message: "Not found" } };
      return {
        json: wanted.map((name) => ({
          path: name,
          signedURL: seen.includes(name) ? sign(signed[1], name) : null,
          error: seen.includes(name) ? null : "Not found",
        })),
      };
    }

    const listed = /^\/object\/list\/([^/]+)$/.exec(path);
    if (listed) {
      if (!isServer(request)) return { status: 403, json: {} };
      const { prefix } = JSON.parse(raw.toString("utf8"));
      const folder = `${files}/${listed[1]}/${prefix}`;
      const names = existsSync(folder) ? readdirSync(folder) : [];
      return {
        json: names
          .filter((name) => !name.endsWith(".type"))
          .map((name) => ({
            name,
            created_at: statSync(`${folder}/${name}`).mtime.toISOString(),
          })),
      };
    }

    const object = /^\/object\/([^/]+)(?:\/(.+))?$/.exec(path);
    if (object?.[2] && request.method === "GET") {
      const file = `${files}/${object[1]}/${object[2]}`;
      if (!isServer(request) || !existsSync(file))
        return { status: 404, json: { message: "Not found" } };
      return {
        bytes: readFileSync(file),
        type: readFileSync(`${file}.type`, "utf8"),
      };
    }
    if (object && request.method === "DELETE") {
      const { prefixes } = JSON.parse(raw.toString("utf8"));
      const gone = await dev(
        "drop_objects",
        { bucket: object[1], paths: prefixes },
        token,
      );
      return { json: gone.map((name) => ({ name })) };
    }
    if (object) {
      const type = request.headers["content-type"] ?? "";
      await dev("put_object", { bucket: object[1], path: object[2] }, token);
      if (type.startsWith("multipart/")) {
        const form = await new Response(raw, {
          headers: { "content-type": type },
        }).formData();
        const file = [...form.values()].find((item) => item instanceof Blob);
        keep(
          object[1],
          object[2],
          Buffer.from(await file.arrayBuffer()),
          file.type,
        );
      } else keep(object[1], object[2], raw, type);
      return { json: { Key: `${object[1]}/${object[2]}`, Id: object[2] } };
    }
    return { status: 404, json: { message: "Not found" } };
  }

  function inbox() {
    const rows = readdirSync(outbox)
      .sort()
      .reverse()
      .map((file) => {
        const mail = JSON.parse(readFileSync(`${outbox}/${file}`, "utf8"));
        return `<li><a href="/outbox/${file.replace(".json", "")}"><b>${escape(mail.subject)}</b><br><small>to ${escape(mail.to.join(", "))}${mail.sent ? ", really sent" : ""}</small></a></li>`;
      });
    return `<!doctype html><meta name="viewport" content="width=device-width"><title>Local emails</title>
<style>body{font:15px system-ui;max-width:680px;margin:40px auto;padding:0 16px}li{list-style:none;border-top:1px solid #ddd}ul{padding:0}a{display:block;padding:12px 0;color:#14171a;text-decoration:none}</style>
<h1>Local emails</h1><p>These stay on this laptop, apart from the ones marked really sent.</p><ul>${rows.join("") || "<li>No emails yet.</li>"}</ul>`;
  }

  async function sendForReal(mail) {
    const name = mail.from.split("<")[0].trim();
    const address = /<([^>]+)>/.exec(realEmail.from)?.[1] ?? realEmail.from;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${realEmail.key}`,
      },
      body: JSON.stringify({
        ...mail,
        from: name ? `${name} <${address}>` : address,
      }),
    });
    return { status: response.status, json: await response.json() };
  }

  async function deliver(mail) {
    const real = mail.to.every((to) =>
      realEmail?.to.includes(to.toLowerCase()),
    );
    const result = real
      ? await sendForReal(mail).catch((error) => ({
          status: 502,
          json: { message: error.message },
        }))
      : { json: { id: "local" } };
    const sent = real && result.status < 300;
    keepMail({ ...mail, sent });
    console.log(
      `email  ${mail.subject}  to ${mail.to.join(", ")}  ${sent ? "really sent" : real ? `not sent: ${result.json?.message}` : "only saved here"}`,
    );
    return result;
  }

  async function answer(request, url, raw) {
    const { pathname, searchParams } = url;
    const path = decodeURIComponent(pathname);
    if (path.startsWith("/auth/v1"))
      return auth(request, path.slice(8), searchParams, raw);
    if (path.startsWith("/storage/v1"))
      return storage(request, path.slice(11), searchParams, raw);
    if (path.startsWith("/google")) {
      const form = (request.headers["content-type"] ?? "").includes("json");
      return google({
        method: request.method,
        path: path.slice(7),
        query: searchParams,
        body:
          form && raw.length
            ? JSON.parse(raw.toString("utf8"))
            : { form: raw.toString("utf8") },
        token: request.headers.authorization ?? "",
      });
    }
    if (path === "/emails") return deliver(JSON.parse(raw.toString("utf8")));
    if (path === "/outbox") return { html: inbox() };
    const mail = /^\/outbox\/(\w+)$/.exec(path);
    if (mail && existsSync(`${outbox}/${mail[1]}.json`)) {
      const saved = JSON.parse(
        readFileSync(`${outbox}/${mail[1]}.json`, "utf8"),
      );
      const text = escape(saved.text ?? "").replace(
        /https?:\/\/\S+/g,
        '<a href="$&">$&</a>',
      );
      return {
        html:
          saved.html ??
          `<!doctype html><meta name="viewport" content="width=device-width"><pre style="font:15px system-ui;white-space:pre-wrap;overflow-wrap:anywhere;max-width:680px;margin:40px auto;padding:0 16px">${text}</pre>`,
      };
    }
    return { status: 404, json: { message: "Not found" } };
  }

  async function passToRest(request, response, url, raw) {
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers))
      if (
        /^(accept|accept-profile|content-profile|content-type|prefer|range|range-unit)$/.test(
          key,
        )
      )
        headers.set(key, value);
    headers.set("Authorization", `Bearer ${bearer(request)}`);
    const reply = await fetch(
      `${rest}${url.pathname.slice("/rest/v1".length)}${url.search}`,
      {
        method: request.method,
        headers,
        body: raw.length ? raw : undefined,
      },
    );
    const out = {};
    for (const key of ["content-type", "content-range", "preference-applied"])
      if (reply.headers.has(key)) out[key] = reply.headers.get(key);
    response.writeHead(reply.status, out);
    response.end(Buffer.from(await reply.arrayBuffer()));
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const open = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "*",
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, open);
      return response.end();
    }
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const raw = Buffer.concat(chunks);
      if (url.pathname.startsWith("/rest/v1/"))
        return await passToRest(request, response, url, raw);

      const reply = await answer(request, url, raw);
      const status = reply.status ?? 200;
      if (reply.bytes) {
        response.writeHead(status, {
          ...open,
          "Content-Type": reply.type,
          ...(reply.name !== null && reply.name !== undefined
            ? {
                "Content-Disposition": `attachment; filename="${reply.name.replace(/"/g, "")}"`,
              }
            : {}),
        });
        return response.end(reply.bytes);
      }
      response.writeHead(status, {
        ...open,
        "Content-Type": reply.html
          ? "text/html; charset=utf-8"
          : "application/json",
      });
      response.end(
        status === 204 ? undefined : (reply.html ?? JSON.stringify(reply.json)),
      );
    } catch (error) {
      response.writeHead(400, { ...open, "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ message: error.message, msg: error.message }),
      );
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

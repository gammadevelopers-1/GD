#!/usr/bin/env node

// Stands in for Supabase and Resend on your laptop, so the meeting calendar
// runs with no keys and no real emails. Local only, never deploy it.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

import { callRpc, openBookingDb } from "./booking-db.mjs";

const PORT = Number(process.env.BOOKING_DEV_PORT ?? 54329);
const OUTBOX = ".booking-dev/outbox";
mkdirSync(OUTBOX, { recursive: true });
const db = await openBookingDb(".booking-dev/db");

const escape = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function send(response, status, body, type = "application/json") {
  response.writeHead(status, { "Content-Type": `${type}; charset=utf-8` });
  response.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function inbox() {
  const rows = readdirSync(OUTBOX)
    .sort()
    .reverse()
    .map((file) => {
      const mail = JSON.parse(readFileSync(`${OUTBOX}/${file}`, "utf8"));
      const id = file.replace(".json", "");
      return `<li><a href="/outbox/${id}"><b>${escape(mail.subject)}</b><br><small>to ${escape(mail.to.join(", "))} from ${escape(mail.from)}</small></a></li>`;
    });
  return `<!doctype html><meta name="viewport" content="width=device-width"><title>Local emails</title>
<style>body{font:15px system-ui;max-width:680px;margin:40px auto;padding:0 16px}li{list-style:none;border-top:1px solid #ddd}ul{padding:0}a{display:block;padding:12px 0;color:#14171a;text-decoration:none}</style>
<h1>Local emails</h1><p>Nothing here was really sent.</p><ul>${rows.join("") || "<li>No emails yet.</li>"}</ul>`;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(pathname);
    if (request.method === "POST" && rpc)
      return send(
        response,
        200,
        await callRpc(db, rpc[1], await readBody(request)),
      );

    if (request.method === "POST" && pathname === "/emails") {
      const mail = await readBody(request);
      const id = String(Date.now()) + Math.random().toString(16).slice(2, 6);
      writeFileSync(`${OUTBOX}/${id}.json`, JSON.stringify(mail, null, 2));
      console.log(`email  ${mail.subject}  ->  ${mail.to.join(", ")}`);
      return send(response, 200, { id });
    }

    if (pathname === "/outbox")
      return send(response, 200, inbox(), "text/html");
    const mail = /^\/outbox\/(\w+)$/.exec(pathname);
    if (mail)
      return send(
        response,
        200,
        JSON.parse(readFileSync(`${OUTBOX}/${mail[1]}.json`, "utf8")).html,
        "text/html",
      );

    send(response, 404, { message: "Not found." });
  } catch (error) {
    send(response, 400, { message: error.message });
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Booking database ready on http://localhost:${PORT}`);
  console.log(`Emails show up at  http://localhost:${PORT}/outbox`);
});

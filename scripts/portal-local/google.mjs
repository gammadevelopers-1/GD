import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const escape = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");

export const page = (title, body) =>
  `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{font:15px system-ui;max-width:640px;margin:40px auto;padding:0 16px;color:#14171a}li{list-style:none;border-top:1px solid #ddd;padding:12px 0}ul{padding:0}a.button{display:inline-block;background:#14171a;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none}pre{white-space:pre-wrap;font:13px/1.5 ui-monospace;color:#555}</style>
<h1>${title}</h1>${body}`;

const at = (date) => new Date(date.dateTime ?? `${date.date}T00:00:00Z`);

function exampleEvents() {
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return [0, 7, 14].flatMap((week) =>
    [
      [0, "14:00", "15:00", "Team catch up"],
      [1, "13:00", "14:00", "Family"],
      [
        2,
        "15:30",
        "16:30",
        "Client review",
        "https://meet.google.com/local-review",
      ],
      [4, "13:30", "14:30", "Gym"],
    ].map(([day, from, to, summary, hangoutLink]) => {
      const date = new Date(monday.getTime() + (week + day) * 86_400_000)
        .toISOString()
        .slice(0, 10);
      return {
        id: randomUUID().replaceAll("-", ""),
        status: "confirmed",
        summary,
        hangoutLink,
        start: { dateTime: `${date}T${from}:00Z` },
        end: { dateTime: `${date}T${to}:00Z` },
      };
    }),
  );
}

export function fakeGoogle(file, port = 54329) {
  let events = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : exampleEvents();
  const save = () => writeFileSync(file, JSON.stringify(events, null, 2));
  save();

  return function handle({ method, path, query, body }) {
    if (path === "/o/oauth2/v2/auth") {
      const back = new URL(query.get("redirect_uri"));
      back.searchParams.set("state", query.get("state") ?? "");
      back.searchParams.set("code", "local-code");
      return {
        html: page(
          "Pretend Google sign in",
          `<p>On the live site this is the real Google page, and Ghulam picks the Gmail account there.</p><p><a class="button" href="${escape(back.href)}">Allow</a></p>`,
        ),
      };
    }
    if (path === "/token") {
      const claims = Buffer.from(
        JSON.stringify({ email: "host.calendar@gamma.test" }),
      ).toString("base64url");
      return {
        json: {
          access_token: "local-access",
          refresh_token: "local-refresh",
          expires_in: 3600,
          id_token: `x.${claims}.x`,
        },
      };
    }
    if (path === "/revoke") return { json: {} };
    if (path === "" || path === "/") {
      const rows = events
        .filter(
          (event) => event.status !== "cancelled" && at(event.end) > new Date(),
        )
        .sort((a, b) => at(a.start) - at(b.start))
        .map(
          (event) =>
            `<li><b>${escape(event.summary)}</b><br>${at(event.start).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "full", timeStyle: "short" })}${event.hangoutLink ? `<br>${escape(event.hangoutLink)}` : ""}${event.description ? `<pre>${escape(event.description)}</pre>` : ""}</li>`,
        );
      return {
        html: page("Pretend Google Calendar", `<ul>${rows.join("")}</ul>`),
      };
    }

    if (path === "/calendar/v3/freeBusy") {
      const from = new Date(body.timeMin);
      const to = new Date(body.timeMax);
      const busy = events
        .filter(
          (event) =>
            event.status !== "cancelled" &&
            at(event.start) < to &&
            at(event.end) > from,
        )
        .map((event) => ({
          start: at(event.start).toISOString(),
          end: at(event.end).toISOString(),
        }));
      return { json: { calendars: { [body.items[0].id]: { busy } } } };
    }

    const route = /^\/calendar\/v3\/calendars\/[^/]+\/events(?:\/(\w+))?$/.exec(
      path,
    );
    if (!route) return { status: 404, json: { error: { message: "No" } } };
    const found = events.find((event) => event.id === route[1]);

    if (method === "GET" && !route[1]) {
      const from = new Date(query.get("timeMin") ?? 0);
      const to = new Date(query.get("timeMax") ?? 8.64e15);
      const items = events
        .filter(
          (event) =>
            event.status !== "cancelled" &&
            at(event.start) < to &&
            at(event.end) > from,
        )
        .sort((a, b) => at(a.start) - at(b.start))
        .map((event) => ({
          htmlLink: `http://localhost:${port}/google`,
          organizer: { self: true },
          ...event,
        }));
      return { json: { items } };
    }

    if (method === "POST") {
      if (events.some((event) => event.id === body.id))
        return { status: 409, json: { error: { message: "Already exists" } } };
      const event = {
        ...body,
        id: body.id ?? randomUUID().replaceAll("-", ""),
        status: "confirmed",
        htmlLink: `http://localhost:${port}/google`,
        hangoutLink: `https://meet.google.com/local-${randomUUID().slice(0, 8)}`,
      };
      events.push(event);
      save();
      return { json: event };
    }
    if (!found) return { status: 404, json: { error: { message: "Gone" } } };
    if (method === "PATCH") Object.assign(found, body);
    if (method === "DELETE") found.status = "cancelled";
    save();
    return method === "DELETE"
      ? { status: 204 }
      : { json: { organizer: { self: true }, ...found } };
  };
}

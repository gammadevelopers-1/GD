import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const HOST = "host.calendar@gamma.test";
const CAREERS = "careers@gammadevelopers.com";

const escape = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");

const page = (title, body) =>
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

// deliver gets every email sent through the pretend mailbox.
export function fakeGoogle(file, port = 54329, deliver = () => null) {
  let events = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : exampleEvents();
  const save = () => writeFileSync(file, JSON.stringify(events, null, 2));
  save();
  const gmail = fakeGmail(join(dirname(file), "gmail.json"), deliver);

  return function handle({ method, path, query, body, token = "" }) {
    // Each account has its own calendar. Older sign ins have no address.
    const account = token.split(":")[1] || HOST;
    const mine = (event) => (event.owner ?? HOST) === account;
    if (path === "/o/oauth2/v2/auth") {
      const mail = (query.get("scope") ?? "").includes("gmail");
      const buttons = (
        mail ? [CAREERS] : [HOST, "waheed.calendar@gamma.test"]
      ).map((email, index) => {
        const back = new URL(query.get("redirect_uri"));
        back.searchParams.set("state", query.get("state") ?? "");
        back.searchParams.set("code", `local-code:${email}`);
        return `<p><a class="button" href="${escape(back.href)}">Allow${index || mail ? ` as ${email}` : ""}</a></p>`;
      });
      return {
        html: page(
          "Pretend Google sign in",
          `<p>On the live site this is the real Google page, and the person picks their own account there.</p>${buttons.join("")}`,
        ),
      };
    }
    if (path === "/token") {
      const form = new URLSearchParams(body.form ?? "");
      const given = form.get("code") ?? form.get("refresh_token") ?? "";
      const email = given.split(":")[1] || HOST;
      const claims = Buffer.from(JSON.stringify({ email })).toString(
        "base64url",
      );
      return {
        json: {
          access_token: `local-access:${email}`,
          refresh_token: `local-refresh:${email}`,
          expires_in: 3600,
          id_token: `x.${claims}.x`,
        },
      };
    }
    if (path.startsWith("/gmail") || path.startsWith("/mail"))
      return gmail({ method, path, query, body });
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
            mine(event) &&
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
            mine(event) &&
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
        owner: account,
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

// The careers mailbox. /google/mail shows it, with a box to answer as the
// candidate, so a whole conversation can be tried on this laptop.
function fakeGmail(file, deliver) {
  let mails = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  const keep = (mail) => {
    const id = randomUUID().replaceAll("-", "").slice(0, 16);
    const made = {
      id,
      threadId: id,
      messageId: `<${id}@mail.test>`,
      at: Date.now(),
      number: mails.length + 1,
      ...mail,
    };
    mails.push(made);
    writeFileSync(file, JSON.stringify(mails, null, 2));
    return made;
  };
  const show = (mail) => ({
    id: mail.id,
    threadId: mail.threadId,
    labelIds: mail.sent ? ["SENT"] : ["INBOX"],
    snippet: mail.text.slice(0, 100),
    internalDate: String(mail.at),
    payload: {
      mimeType: "text/plain",
      headers: [
        { name: "From", value: mail.from },
        { name: "To", value: mail.to },
        { name: "Subject", value: mail.subject },
        { name: "Message-ID", value: mail.messageId },
      ],
      body: { data: Buffer.from(mail.text).toString("base64url") },
    },
  });

  return ({ method, path, query, body }) => {
    if (path === "/mail/answer") {
      const last = mails
        .filter((mail) => mail.threadId === query.get("thread"))
        .at(-1);
      if (!last) return { status: 404, json: { error: { message: "Gone" } } };
      keep({
        threadId: last.threadId,
        from: last.sent ? last.to : last.from,
        to: CAREERS,
        subject: last.subject.replace(/^(re: )?/i, "Re: "),
        // Gmail adds the earlier email under the answer, like this.
        text: `${query.get("text") || "Thank you."}\r\n\r\nOn ${new Date(last.at).toUTCString()}, ${last.from}\r\nwrote:\r\n\r\n${last.text.replace(/^/gm, "> ")}\r\n`,
      });
    }
    if (path === "/mail/new")
      keep({
        from: query.get("from") || "someone@mail.test",
        to: CAREERS,
        subject: query.get("subject") || "My application",
        text: query.get("text") || "Hello.",
      });
    if (path.startsWith("/mail")) {
      const threads = Map.groupBy(mails, (mail) => mail.threadId);
      const rows = [...threads]
        .reverse()
        .map(
          ([thread, list]) =>
            `<li><b>${escape(list[0].subject)}</b>${list
              .map(
                (mail) =>
                  `<pre>${escape(mail.from)}\n${escape(mail.text)}</pre>`,
              )
              .join(
                "",
              )}<form action="/google/mail/answer"><input type="hidden" name="thread" value="${thread}"><input name="text" size="50" placeholder="Answer as the candidate"> <button>Send</button></form></li>`,
        );
      return {
        html: page(
          "Pretend careers mailbox",
          `<form action="/google/mail/new"><input name="from" size="26" placeholder="The candidate's email" required> <input name="subject" size="20" placeholder="Subject"> <input name="text" size="36" placeholder="Write as the candidate"> <button>Send</button></form><ul>${rows.join("")}</ul>`,
        ),
      };
    }

    const route = path.replace("/gmail/v1/users/me", "");
    if (route === "/profile")
      return {
        json: { emailAddress: CAREERS, historyId: String(mails.length + 1) },
      };
    if (route === "/messages/send" && method === "POST") {
      if (
        body.threadId &&
        !mails.some((mail) => mail.threadId === body.threadId)
      )
        return {
          status: 400,
          json: { error: { message: "Invalid thread_id value" } },
        };
      const raw = Buffer.from(body.raw, "base64url").toString("utf8");
      const [head] = raw.split("\r\n\r\n");
      const header = (name) =>
        new RegExp(`^${name}: (.*)$`, "m")
          .exec(head)?.[1]
          .trim()
          .replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, text) =>
            Buffer.from(text, "base64").toString("utf8"),
          ) ?? "";
      const partOf = (type) => {
        const found = new RegExp(
          `Content-Type: ${type}[^\\r\\n]*\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]*)`,
        ).exec(raw);
        return found ? Buffer.from(found[1], "base64").toString("utf8") : "";
      };
      const made = keep({
        sent: true,
        from: header("From"),
        to: header("To"),
        subject: header("Subject"),
        text: partOf("text/plain"),
        html: partOf("text/html") || undefined,
        ...(body.threadId ? { threadId: body.threadId } : null),
      });
      deliver({ ...made, mailbox: CAREERS });
      return { json: { id: made.id, threadId: made.threadId } };
    }
    if (route === "/messages") {
      const who = [...(query.get("q") ?? "").matchAll(/from:"([^"]+)"/g)];
      const wanted = mails.filter(
        (mail) =>
          !who.length ||
          who.some(([, address]) =>
            `${mail.from} ${mail.to}`.toLowerCase().includes(address),
          ),
      );
      return {
        json: {
          messages: wanted.map(({ id, threadId }) => ({ id, threadId })),
        },
      };
    }
    if (route === "/history") {
      const from = Number(query.get("startHistoryId"));
      return {
        json: {
          historyId: String(mails.length + 1),
          history: mails
            .filter((mail) => mail.number >= from)
            .map(({ id, threadId }) => ({
              messagesAdded: [{ message: { id, threadId } }],
            })),
        },
      };
    }
    const found = mails.find((mail) => route === `/messages/${mail.id}`);
    return found
      ? { json: show(found) }
      : { status: 404, json: { error: { message: "Gone" } } };
  };
}

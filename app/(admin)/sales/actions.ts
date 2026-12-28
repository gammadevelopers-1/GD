"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { getViewer, VIEW_ONLY, type Viewer } from "@/data/auth";
import { getCompanyDocuments, getPortfolio } from "@/data/company";
import {
  findPeople,
  getCall,
  getLeads,
  getPerson,
  getSalesAccess,
  getSalesOptions,
  importMatches,
  write,
  type SalesResult,
} from "@/data/sales";
import {
  isClock,
  isDateKey,
  isTimezone,
  type Interval,
} from "@/lib/booking/schedule";
import { bookingOrigin } from "@/lib/booking/notify";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import {
  briefTemplate,
  checkDoc,
  docIsEmpty,
  notesOf,
  readDoc,
} from "@/lib/sales/brief";
import type { ImportRow } from "@/lib/sales/csv";
import { eventScore } from "@/lib/sales/event-match";
import {
  filterParams,
  LEAD_SORTS,
  readFilters,
  type LeadFilters,
  type LeadSort,
} from "@/lib/sales/filters";
import {
  dropCall,
  eventId,
  eventsToLink,
  eventToLink,
  findEvent,
  googleBusy,
  problemOf,
  pushCall,
  removeGoogleLogin,
  type PushResult,
} from "@/lib/sales/google";
import { companyFileUrl } from "@/lib/company/files";
import {
  buildAssignedEmail,
  buildCallEmail,
  mailPerson,
} from "@/lib/sales/email";
import { tellCancelled, tellPushed } from "@/lib/sales/notify";
import {
  cleanLink,
  cleanLinkedin,
  cleanLinkedinId,
  linkedinIdOf,
} from "@/lib/sales/linkedin";
import { TITLE_MAX } from "@/lib/sales/meeting-title";
import {
  askedText,
  DEALS,
  isAsked,
  nextProblem,
  type NextInput,
  type ResultInput,
} from "@/lib/sales/result";
import { isStage, isTemperature } from "@/lib/sales/stages";
import type {
  Call,
  ImportMatch,
  LinkOption,
  Person,
  PersonPage,
  SalesFile,
  SalesMember,
  SalesSettings,
  Ticked,
  Written,
} from "@/lib/sales/types";
import { readPerson, type PersonInput } from "@/lib/sales/validate";
import { createClient } from "@/lib/supabase/server";
import { canSee } from "@/lib/team/tabs";

const FILE_BUCKET = "app-sales-files";
const FILE_MAX = 25 * 1024 * 1024;
const PEOPLE_AT_ONCE = 30;

const readFilterInput = (filters: LeadFilters) =>
  readFilters(Object.fromEntries(filterParams(filters)));

const wrong = (message: string) => ({ ok: false as const, message });
const GONE = wrong("That is no longer here. Reload the page.");

async function save<T = null>(fn: string, args: Record<string, unknown>) {
  const result = await write<T>(fn, args);
  if (result.ok) revalidatePath("/sales", "layout");
  return result;
}

async function saveAndTell<T = null>(
  fn: string,
  args: Record<string, unknown>,
) {
  const result = await save<T>(fn, args);
  if (result.ok) after(pushNews);
  return result;
}

export async function searchPeople(
  query: string,
  campaign: string | null = null,
  skip = 0,
): Promise<{ people: Person[]; more: boolean }> {
  const access = await getSalesAccess();
  if (!access.use || (campaign && !isUuid(campaign)))
    return { people: [], more: false };
  const from = Math.max(0, Math.floor(Number(skip)) || 0);
  const people = await findPeople(
    String(query).slice(0, 80),
    campaign,
    from,
    PEOPLE_AT_ONCE + 1,
  );
  return {
    people: people.slice(0, PEOPLE_AT_ONCE),
    more: people.length > PEOPLE_AT_ONCE,
  };
}

export async function savePerson(
  id: string | null,
  input: Partial<PersonInput>,
): Promise<SalesResult<string>> {
  if (id && !isUuid(id)) return GONE;
  const read = readPerson(input);
  if (!read.ok) return read;
  const before = id ? await getPerson(id) : null;
  const after = { ...before?.person, ...read.value };
  if ((!id || before) && !after.fullName && !after.linkedinUrl)
    return wrong("Add a name or a LinkedIn link.");
  const saved = await save<string>("app_sales_save_person", {
    target: id,
    payload: read.value,
  });
  if (saved.ok && before) await inviteLater(before, read.value.email);
  return saved;
}

async function inviteLater(before: PersonPage, email: unknown) {
  if (typeof email !== "string" || !email) return;
  if (email === before.person.email) return;
  const call = before.meetings.find(
    (item) => item.status === "booked" && new Date(item.startsAt) > new Date(),
  );
  if (!call) return;
  const { settings } = await getSalesOptions();
  await pushCall({ ...call, email }, await bookingOrigin(), settings.timezone);
}

export async function removePerson(id: string) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_remove_person", { target: id });
}

export async function addWarmLead(
  input: Partial<PersonInput>,
  notes: unknown,
  dueOn: string,
): Promise<SalesResult<string>> {
  const read = readPerson(input);
  if (!read.ok) return read;
  if (!read.value.fullName && !read.value.linkedinUrl)
    return wrong("Add a name or a LinkedIn link.");
  if (dueOn && !isDateKey(dueOn)) return wrong("Pick a real date.");
  const doc = checkDoc(notes);
  if (typeof doc === "string") return wrong(doc);
  return save<string>("app_sales_add_warm", {
    person: read.value,
    notes: docIsEmpty(doc) ? null : doc,
    due_on: dueOn || null,
  });
}

export async function setWarm(id: string, on: boolean) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_set_warm", { target: id, turn_on: on === true });
}

export async function setOwner(id: string, owner: string) {
  if (!isUuid(id) || !isUuid(owner)) return GONE;
  return saveAndTell("app_sales_set_owner", { target: id, new_owner: owner });
}

export async function setStar(id: string, starred: boolean) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_set_star", { target: id, starred: starred === true });
}

export async function setTemperature(id: string, value: string) {
  if (!isUuid(id) || !isTemperature(value)) return GONE;
  return save("app_sales_set_temperature", { target: id, value });
}

function readStageFields(stage: string, fields: Record<string, string>) {
  if (!isStage(stage)) return wrong("That stage does not exist.");
  const value = { ...fields };
  if (value.date && !isDateKey(value.date)) return wrong("Pick a date.");
  if (value.proposalUrl) {
    const url = cleanLink(value.proposalUrl);
    if (!url) return wrong("The proposal link is not a valid link.");
    value.proposalUrl = url;
  }
  if (value.value) {
    const amount = Number(value.value.replace(/[, ]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e11)
      return wrong("The value must be a number above zero.");
    value.value = String(amount);
  }
  if (value.messageNumber && !/^([1-9]|[1-4]\d|50)$/.test(value.messageNumber))
    return wrong("The message number must be between 1 and 50.");
  return { ok: true as const, value };
}

export async function moveLead(
  id: string,
  stage: string,
  fields: Record<string, string> = {},
) {
  if (!isUuid(id)) return GONE;
  const read = readStageFields(stage, fields);
  if (!read.ok) return read;
  return save("app_sales_move", {
    target: id,
    to_stage: stage,
    fields: read.value,
  });
}

export async function addNote(id: string, body: string) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_add_note", {
    target: id,
    body: String(body).slice(0, 8000),
  });
}

export async function logMessage(
  id: string,
  input: { direction: "sent" | "received"; body: string; date: string },
) {
  if (!isUuid(id)) return GONE;
  if (!isDateKey(input.date)) return wrong("Pick a date.");
  return save("app_sales_log_message", {
    target: id,
    direction: input.direction === "sent" ? "sent" : "received",
    body: String(input.body).slice(0, 8000),
    on_date: input.date,
  });
}

// Emails whoever got something to do from someone else.
async function mailAssigned(
  to: string | null | undefined,
  viewer: Viewer | null,
  input: Omit<Parameters<typeof buildAssignedEmail>[0], "from">,
) {
  if (!to || !viewer || to === viewer.id) return;
  await mailPerson(
    to,
    buildAssignedEmail(
      { ...input, from: viewer.displayName ?? viewer.fullName },
      await bookingOrigin(),
    ),
  );
}

async function leadName(id: string) {
  return (await getPerson(id))?.person.fullName || "A lead";
}

export async function saveStep(input: {
  // Who had it before, so only a new person is emailed.
  was?: string | null;
  id: string | null;
  personId: string;
  meetingId: string | null;
  title: string;
  who: string | null;
  dueOn: string | null;
}) {
  if (!isUuid(input.personId)) return GONE;
  if (input.id !== null && !isUuid(input.id)) return GONE;
  if (input.dueOn && !isDateKey(input.dueOn)) return wrong("Pick a real date.");
  if (!String(input.title).trim()) return wrong("Write the action item.");
  const theirs = input.who === "theirs";
  const owner = !theirs && input.who && isUuid(input.who) ? input.who : null;
  const title = String(input.title).trim().slice(0, 300);
  const saved = await saveAndTell("app_sales_save_step", {
    target: input.id,
    person_id: input.personId,
    meeting_id:
      input.meetingId && isUuid(input.meetingId) ? input.meetingId : null,
    title,
    side: theirs ? "theirs" : "ours",
    owner_id: owner,
    due_on: input.dueOn || null,
  });
  if (saved.ok && owner && owner !== input.was) {
    const viewer = await getViewer();
    after(async () =>
      mailAssigned(owner, viewer, {
        personId: input.personId,
        heading: `${await leadName(input.personId)}: ${title}`,
        lines: [],
        dueOn: input.dueOn,
      }),
    );
  }
  return saved;
}

export async function moveStep(id: string, date: string) {
  if (!isUuid(id)) return GONE;
  if (!isDateKey(date)) return wrong("Pick a date.");
  return save("app_sales_move_step", { target: id, on_date: date });
}

const cleanNext = (next: NextInput): NextInput => ({
  mode: next.mode === "lost" || next.mode === "nurture" ? next.mode : "step",
  id: next.id && isUuid(next.id) ? next.id : null,
  title: String(next.title ?? "")
    .trim()
    .slice(0, 300),
  ownerId: isUuid(next.ownerId) ? next.ownerId : "",
  dueOn: isDateKey(next.dueOn) ? next.dueOn : "",
  reason: String(next.reason ?? "")
    .trim()
    .slice(0, 500),
});

async function mailNext(personId: string, next: NextInput) {
  if (next.mode !== "step") return;
  const viewer = await getViewer();
  after(async () =>
    mailAssigned(next.ownerId, viewer, {
      personId,
      heading: `${await leadName(personId)}: ${next.title}`,
      lines: [],
      dueOn: next.dueOn,
    }),
  );
}

export async function setNext(
  personId: string,
  input: NextInput,
): Promise<SalesResult> {
  if (!isUuid(personId)) return GONE;
  const next = cleanNext(input);
  const { today } = await getSalesOptions();
  const problem = nextProblem(next, today);
  if (problem) return wrong(problem);
  const saved = await saveAndTell("app_sales_set_next", {
    target: personId,
    next,
  });
  if (saved.ok) await mailNext(personId, next);
  return saved;
}

export async function remind(
  personId: string,
  input: { who: string; date: string; time: string; note: string },
): Promise<SalesResult> {
  if (!isUuid(personId) || !isUuid(input.who)) return GONE;
  if (!isDateKey(input.date)) return wrong("Pick a date.");
  if (input.time && !isClock(input.time)) return wrong("Pick a time.");
  const note = String(input.note).trim().slice(0, 300);
  const saved = await saveAndTell("app_sales_remind", {
    target: personId,
    who: input.who,
    on_date: input.date,
    at_time: input.time || null,
    note: note || null,
  });
  if (!saved.ok) return saved;
  const viewer = await getViewer();
  after(async () =>
    mailAssigned(input.who, viewer, {
      personId,
      heading: `${await leadName(personId)}: ${note || "Follow up"}`,
      lines: [],
      dueOn: input.date,
    }),
  );
  return { ok: true, data: null };
}

export type AskForm = {
  me: string;
  today: string;
  timezone: string;
  team: SalesMember[];
  call: Call | null;
};

// What the pop ups need: today, the team and the meeting they ask about.
export async function askForm(
  meetingId: string | null,
): Promise<SalesResult<AskForm>> {
  if (meetingId && !isUuid(meetingId)) return GONE;
  const [access, viewer] = await Promise.all([getSalesAccess(), getViewer()]);
  if (!access.write || !viewer) return wrong(VIEW_ONLY);
  const [page, { today, settings, team }] = await Promise.all([
    meetingId ? getCall(meetingId) : null,
    getSalesOptions(),
  ]);
  if (meetingId && !page) return GONE;
  return {
    ok: true,
    data: {
      me: viewer.id,
      today,
      timezone: settings.timezone,
      team,
      call: page?.meeting ?? null,
    },
  };
}

export async function saveResult(
  id: string,
  input: ResultInput,
): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  if (!Object.hasOwn(DEALS, input.kind))
    return wrong("Pick client or partnership.");
  if (!isTemperature(input.temperature))
    return wrong("Pick cold, warm or hot.");
  const discussed = checkDoc(input.discussed);
  if (typeof discussed === "string") return wrong(discussed);
  if (docIsEmpty(discussed)) return wrong("Write what was discussed.");
  const videoUrl = input.videoUrl.trim() ? cleanLink(input.videoUrl) : "";
  if (videoUrl === null) return wrong("The video link does not look right.");
  const asked = (Array.isArray(input.asked) ? input.asked : []).filter(isAsked);
  const sendTo = String(input.sendTo ?? "").trim();
  if (asked.length && sendTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sendTo))
    return wrong("The email does not look right.");
  const { today } = await getSalesOptions();
  const next = input.next ? cleanNext(input.next) : null;
  if (next) {
    // Sending what they asked for can be the next step itself.
    const onlySending = next.mode === "step" && !next.title && asked.length > 0;
    const problem = nextProblem(
      onlySending ? { ...next, title: "Send" } : next,
      today,
    );
    if (problem) return wrong(problem);
  }
  const saved = await saveAndTell("app_sales_save_result", {
    target: id,
    payload: {
      kind: input.kind,
      discussed,
      needs: String(input.needs ?? "").slice(0, 2000),
      asked,
      askedOther: String(input.askedOther ?? "").slice(0, 120),
      sendTo: asked.length ? sendTo : "",
      videoUrl,
      temperature: input.temperature,
      next,
    },
  });
  if (!saved.ok) return saved;
  const { personId, items } = saved.data as unknown as {
    personId: string;
    items: string[];
  };
  if (next?.mode === "step" && (items.length || next.title)) {
    const viewer = await getViewer();
    after(async () => {
      const name = await leadName(personId);
      await mailAssigned(next.ownerId, viewer, {
        personId,
        heading: items.length
          ? `${name} needs the ${askedText(asked, input.askedOther)}`
          : `${name}: ${next.title}`,
        lines: items.length
          ? [
              `Send ${items.length > 1 ? "them" : "it"} to ${sendTo || "them"}.`,
              ...(next.title ? [`Then: ${next.title}.`] : []),
            ]
          : [],
        dueOn: next.dueOn,
      });
    });
  }
  return { ok: true, data: null };
}

export async function resultLater(id: string) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_result_later", { target: id });
}

export type SendFile = {
  id: string;
  name: string;
  from: "Portfolio" | "Documents";
  url: string;
};

// Only what this person can already open in the Portfolio and Documents tabs.
export async function filesToSend(): Promise<SendFile[]> {
  const viewer = await getViewer();
  if (!viewer) return [];
  const [projects, documents] = await Promise.all([
    canSee(viewer, "portfolio") ? getPortfolio() : [],
    canSee(viewer, "documents") ? getCompanyDocuments() : [],
  ]);
  return [
    ...documents.map((item) => ({
      id: item.id,
      name: item.title || item.name,
      from: "Documents" as const,
      url: companyFileUrl(item, true),
    })),
    ...projects.flatMap((item) =>
      item.liveUrl
        ? [
            {
              id: item.id,
              name: item.name,
              from: "Portfolio" as const,
              url: item.liveUrl,
            },
          ]
        : [],
    ),
  ];
}

export async function setMembers(
  id: string,
  members: string[],
): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  if (!Array.isArray(members) || members.length > 100 || !members.every(isUuid))
    return wrong("Pick people from the list.");
  return save("app_sales_set_members", { target: id, members });
}

export async function tickStep(
  id: string,
  done: boolean,
): Promise<SalesResult<Ticked | null>> {
  if (!isUuid(id)) return GONE;
  return save<Ticked | null>("app_sales_tick_step", {
    target: id,
    done: Boolean(done),
  });
}

export async function saveFollowDays(days: number[]): Promise<SalesResult> {
  if (
    !Array.isArray(days) ||
    days.length > 12 ||
    days.some((day) => !Number.isInteger(day) || day < 1 || day > 365)
  )
    return wrong("Up to 12 follow ups, between day 1 and day 365.");
  const saved = await save("app_sales_save_follow_days", { days });
  if (!saved.ok) return saved;
  revalidatePath("/settings");
  return { ok: true, data: null };
}

export async function removeStep(id: string) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_remove_step", { target: id });
}

type FileTarget = {
  personId: string;
  meetingId: string | null;
  direction: "received" | "sent";
};

export async function addLink(
  target: FileTarget,
  input: { name: string; url: string },
) {
  if (!isUuid(target.personId)) return GONE;
  const url = cleanLink(input.url);
  if (!url) return wrong("That link does not look right.");
  return save("app_sales_add_file", {
    person_id: target.personId,
    payload: {
      direction: target.direction,
      meetingId: target.meetingId,
      name: (input.name.trim() || new URL(url).hostname).slice(0, 200),
      url,
    },
  });
}

export async function startUpload(
  personId: string,
  file: { name: string; size: number },
): Promise<SalesResult<{ path: string; url: string }>> {
  if (!isUuid(personId)) return GONE;
  if (!file.size) return wrong("That file is empty.");
  if (file.size > FILE_MAX) return wrong("Files can be up to 25 MB.");
  const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-100) || "file";
  const path = `${personId}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(FILE_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return wrong("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

export async function finishUpload(
  target: FileTarget,
  file: { path: string; name: string; size: number; type: string },
) {
  if (!isUuid(target.personId)) return GONE;
  return save("app_sales_add_file", {
    person_id: target.personId,
    payload: {
      direction: target.direction,
      meetingId: target.meetingId,
      name: file.name.slice(0, 200),
      path: file.path,
      mimeType: file.type.slice(0, 120),
      sizeBytes: Math.round(file.size),
    },
  });
}

async function checkGoogle(
  startsAt: string,
  endsAt: string,
  settings: SalesSettings,
  own?: Interval,
) {
  const google = await googleBusy(startsAt, endsAt);
  if (!google.connected) return null;
  if (!google.ok)
    return `Google Calendar could not be checked. ${google.problem}`;
  const clash = google.busy.some(
    (slot) =>
      new Date(slot.startsAt) < new Date(endsAt) &&
      new Date(slot.endsAt) > new Date(startsAt) &&
      !(
        own &&
        new Date(slot.startsAt) >= new Date(own.startsAt) &&
        new Date(slot.endsAt) <= new Date(own.endsAt)
      ),
  );
  return clash
    ? `${settings.host} is busy then in Google Calendar. Pick another time.`
    : null;
}

export type GoogleAnswer = { problem: string | null; refused: string | null };

function answerOf(pushed: PushResult): GoogleAnswer {
  return {
    problem: pushed.ok ? null : pushed.problem,
    refused: pushed.refused,
  };
}

function readSlot(startsAt: string, minutes: number) {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return null;
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) return null;
  return {
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
  };
}

export async function bookCall(input: {
  personId: string | null;
  person: Partial<PersonInput>;
  title: string;
  startsAt: string;
  minutes?: number;
  brief?: unknown;
  also?: string[];
}): Promise<
  SalesResult<
    {
      id: string;
      reminder: { id: string; title: string; dueOn: string | null } | null;
    } & GoogleAnswer
  >
> {
  if (input.personId && !isUuid(input.personId)) return GONE;
  const also = input.also ?? [];
  if (!Array.isArray(also) || also.length > 30 || !also.every(isUuid))
    return wrong("Pick people from the list.");
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const read = readPerson(input.person);
  if (!read.ok) return read;
  if (!read.value.company) return wrong("Add the company name.");
  const title = String(input.title ?? "").trim();
  if (!title) return wrong("Add a meeting title.");
  if (title.length > TITLE_MAX) return wrong("The meeting title is too long.");
  const brief = checkDoc(input.brief ?? { type: "doc", content: [] });
  if (typeof brief === "string") return wrong(brief);

  const { settings } = await getSalesOptions();
  const slot = readSlot(input.startsAt, input.minutes ?? settings.callMinutes);
  if (!slot) return wrong("Pick a time on the calendar.");
  const clash = await checkGoogle(slot.startsAt, slot.endsAt, settings);
  if (clash) return wrong(clash);

  const booked = await write<Call>("app_sales_book", {
    target: input.personId,
    person: read.value,
    slot_start: slot.startsAt,
    slot_end: slot.endsAt,
    brief,
    also,
    title,
  });
  if (!booked.ok) return booked;
  after(pushNews);

  const origin = await bookingOrigin();
  const pushed = await pushCall(booked.data, origin, settings.timezone);
  after(() =>
    tellPushed(booked.data, pushed, { origin, timezone: settings.timezone }),
  );
  revalidatePath("/sales", "layout");
  const lead = await getPerson(booked.data.personId);
  const reminder =
    lead?.steps.find((step) => step.kind === "reminder" && !step.doneAt) ??
    null;
  return {
    ok: true,
    data: {
      id: booked.data.id,
      reminder: reminder && {
        id: reminder.id,
        title: reminder.title,
        dueOn: reminder.dueOn,
      },
      ...answerOf(pushed),
    },
  };
}

export async function rescheduleCall(
  id: string,
  startsAt: string,
  reason: string,
): Promise<SalesResult<GoogleAnswer>> {
  if (!isUuid(id)) return GONE;
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const [page, { settings }] = await Promise.all([
    getCall(id),
    getSalesOptions(),
  ]);
  if (!page) return GONE;
  const slot = readSlot(
    startsAt,
    Math.round(
      (new Date(page.meeting.endsAt).getTime() -
        new Date(page.meeting.startsAt).getTime()) /
        60_000,
    ),
  );
  if (!slot) return wrong("Pick a time on the calendar.");
  if (page.meeting.linked) {
    const event = await findEvent(eventId(page.meeting));
    if (!event.ok) return wrong(event.problem);
  }
  const clash = await checkGoogle(
    slot.startsAt,
    slot.endsAt,
    settings,
    page.meeting,
  );
  if (clash) return wrong(clash);

  const moved = await write<Call>("app_sales_reschedule", {
    target: id,
    slot_start: slot.startsAt,
    slot_end: slot.endsAt,
    reason: reason.trim().slice(0, 500) || null,
  });
  if (!moved.ok) return moved;
  after(pushNews);
  const origin = await bookingOrigin();
  const pushed = await pushCall(moved.data, origin, settings.timezone);
  after(() =>
    tellPushed(moved.data, pushed, {
      origin,
      timezone: settings.timezone,
      reason: reason.trim(),
    }),
  );
  revalidatePath("/sales", "layout");
  return { ok: true, data: answerOf(pushed) };
}

const readSeen = (seen: number | null) =>
  Number.isInteger(seen) ? seen : null;

export async function saveBrief(
  id: string,
  input: unknown,
  seen: number | null,
): Promise<SalesResult<Written>> {
  if (!isUuid(id)) return GONE;
  const brief = checkDoc(input);
  if (typeof brief === "string") return wrong(brief);
  return write<Written>("app_sales_save_brief", {
    target: id,
    brief,
    seen: readSeen(seen),
  });
}

export async function saveNotes(
  id: string,
  input: unknown,
  seen: number | null,
): Promise<SalesResult<Written>> {
  if (!isUuid(id)) return GONE;
  const notes = checkDoc(input);
  if (typeof notes === "string") return wrong(notes);
  return write<Written>("app_sales_save_notes", {
    target: id,
    notes,
    seen: readSeen(seen),
  });
}

export async function leadNotes(
  id: string,
): Promise<SalesResult<{ notes: unknown; files: SalesFile[] }>> {
  if (!isUuid(id)) return GONE;
  const found = await write<{ notes: unknown; files: SalesFile[] } | null>(
    "app_sales_notes",
    { target: id },
  );
  if (!found.ok) return found;
  return found.data ? { ok: true, data: found.data } : GONE;
}

export async function moveGoogleEvent(
  id: string,
  startsAt: string,
): Promise<SalesResult> {
  if (!/^\w{5,1024}$/.test(id)) return GONE;
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const [event, { settings }] = await Promise.all([
    findEvent(id),
    getSalesOptions(),
  ]);
  if (!event.ok) return wrong(event.problem);
  if (new Date(event.endsAt).getTime() <= Date.now())
    return wrong("That event is already over.");
  const slot = readSlot(
    startsAt,
    Math.round(
      (new Date(event.endsAt).getTime() - new Date(event.startsAt).getTime()) /
        60_000,
    ),
  );
  if (!slot || new Date(slot.startsAt).getTime() <= Date.now())
    return wrong("Pick a time that is still to come.");
  const clash = await checkGoogle(slot.startsAt, slot.endsAt, settings, event);
  if (clash) return wrong(clash);
  try {
    await event.move(slot, settings.timezone);
  } catch (error) {
    return wrong(problemOf(error));
  }
  revalidatePath("/sales", "layout");
  return { ok: true, data: null };
}

const DAY = 86_400_000;

export async function calendarEvents(
  personId: string,
): Promise<SalesResult<LinkOption[]>> {
  if (!isUuid(personId)) return GONE;
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const now = Date.now();
  const [page, found] = await Promise.all([
    getPerson(personId),
    eventsToLink(
      new Date(now - 30 * DAY).toISOString(),
      new Date(now + 90 * DAY).toISOString(),
    ),
  ]);
  if (!page) return GONE;
  if (!found.ok) return wrong(found.problem);

  const linked = await write<
    { eventId: string; meetingId: string; personId: string; name: string }[]
  >("app_sales_linked_events", {
    ids: found.events.map((event) => event.id),
  });
  if (!linked.ok) return linked;
  const owners = new Map(linked.data.map((item) => [item.eventId, item]));

  const away = (event: { startsAt: string }) =>
    Math.abs(new Date(event.startsAt).getTime() - now);
  const options = found.events.map((event) => {
    const owner = owners.get(event.id);
    return {
      id: event.id,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      guests: event.guests ?? [],
      score: Math.max(
        eventScore(page.person, event),
        owner?.personId === personId ? 1 : 0,
      ),
      linked: owner
        ? {
            meetingId: owner.meetingId,
            personId: owner.personId,
            name: owner.name,
          }
        : null,
    };
  });
  options.sort((a, b) => b.score - a.score || away(a) - away(b));
  return { ok: true, data: options.slice(0, 500) };
}

export async function linkEvent(
  personId: string,
  id: string,
): Promise<SalesResult<{ id: string }>> {
  if (!isUuid(personId) || !/^\w{5,1024}$/.test(id)) return GONE;
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const found = await eventToLink(id);
  if (!found.ok) return wrong(found.problem);
  const linked = await write<Call>("app_sales_link_event", {
    target: personId,
    payload: found.event,
  });
  if (!linked.ok) return linked;
  revalidatePath("/sales", "layout");
  return { ok: true, data: { id: linked.data.id } };
}

export async function changeLinkedLead(
  id: string,
  personId: string,
): Promise<SalesResult<{ id: string }>> {
  if (!isUuid(id) || !isUuid(personId)) return GONE;
  const moved = await save<Call>("app_sales_change_lead", {
    target: id,
    person: personId,
  });
  return moved.ok ? { ok: true, data: { id: moved.data.id } } : moved;
}

export async function unlinkEvent(id: string): Promise<SalesResult<string>> {
  if (!isUuid(id)) return GONE;
  return save<string>("app_sales_unlink_event", { target: id });
}

export async function cancelCall(
  id: string,
  reason: string,
  input: NextInput | null = null,
): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  const next = input ? cleanNext(input) : null;
  if (next) {
    const problem = nextProblem(next, (await getSalesOptions()).today);
    if (problem) return wrong(problem);
  }
  const cancelled = await write<Call>("app_sales_cancel", {
    target: id,
    reason: reason.trim().slice(0, 500) || null,
  });
  if (!cancelled.ok) return cancelled;
  after(pushNews);
  const { settings } = await getSalesOptions();
  const dropped = await dropCall(cancelled.data);
  const origin = await bookingOrigin();
  after(() =>
    tellCancelled(cancelled.data, dropped, {
      origin,
      timezone: settings.timezone,
      reason: reason.trim(),
    }),
  );
  const planned = next
    ? await write("app_sales_set_next", {
        target: cancelled.data.personId,
        next,
      })
    : null;
  if (next && planned?.ok) await mailNext(cancelled.data.personId, next);
  revalidatePath("/sales", "layout");
  return planned && !planned.ok
    ? wrong(`The meeting is cancelled. ${planned.message}`)
    : { ok: true, data: null };
}

export async function markNoShow(id: string): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  const page = await getCall(id);
  if (!page) return GONE;
  const saved = await saveAndTell("app_sales_no_show", { target: id });
  if (!saved.ok) return saved;
  const [viewer, { settings }] = await Promise.all([
    getViewer(),
    getSalesOptions(),
  ]);
  const booker = page.meeting.bookedById;
  if (booker && booker !== viewer?.id)
    after(async () =>
      mailPerson(
        booker,
        buildCallEmail("no_show", {
          call: page.meeting,
          origin: await bookingOrigin(),
          timezone: settings.timezone,
        }),
      ),
    );
  return { ok: true, data: null };
}

async function keepStartingBrief(id: string): Promise<SalesResult | null> {
  const [page, { profiles }] = await Promise.all([
    getCall(id),
    getSalesOptions(),
  ]);
  if (!page || !docIsEmpty(readDoc(page.meeting.brief))) return null;
  const { person, notes, files } = page;
  const profile = profiles.find((item) => item.id === person.profileId);
  return write("app_sales_save_brief", {
    target: id,
    brief: briefTemplate(
      { ...person, profile: profile?.name ?? null },
      notesOf(notes, person, files),
    ),
  });
}

export async function shareBrief(
  id: string,
  on: boolean,
): Promise<SalesResult<string | null>> {
  if (!isUuid(id)) return GONE;
  if (on === true) {
    const kept = await keepStartingBrief(id);
    if (kept && !kept.ok) return kept;
  }
  const result = await write<string | null>("app_sales_share_brief", {
    target: id,
    turn_on: on === true,
  });
  if (result.ok) revalidatePath(`/sales/meetings/${id}`);
  return result;
}

export async function shareNotes(
  id: string,
  on: boolean,
): Promise<SalesResult<string | null>> {
  if (!isUuid(id)) return GONE;
  const result = await write<string | null>("app_sales_share_notes", {
    target: id,
    turn_on: on === true,
  });
  if (result.ok) revalidatePath(`/sales/people/${id}`);
  return result;
}

export async function saveTranscript(
  id: string,
  input: unknown,
  seen: number | null,
): Promise<SalesResult<Written>> {
  if (!isUuid(id)) return GONE;
  const transcript = checkDoc(input, true);
  if (typeof transcript === "string") return wrong(transcript);
  const saved = await write<Written & { finished: boolean }>(
    "app_sales_save_transcript",
    { target: id, transcript, seen: readSeen(seen) },
  );
  if (!saved.ok) return saved;
  if (saved.data.finished) {
    after(pushNews);
    revalidatePath("/sales", "layout");
  }
  return saved;
}

export async function saveMeetingEmails(emails: string[]) {
  if (
    !Array.isArray(emails) ||
    emails.length > 10 ||
    emails.some((email) => typeof email !== "string" || email.length > 254)
  )
    return wrong("Up to 10 emails.");
  const saved = await write("app_sales_save_notify", { emails });
  if (!saved.ok) return saved;
  revalidatePath("/settings");
  return { ok: true as const, data: null };
}

export async function retrySync(id: string): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  const access = await getSalesAccess();
  if (!access.write) return wrong(VIEW_ONLY);
  const [page, { settings }] = await Promise.all([
    getCall(id),
    getSalesOptions(),
  ]);
  if (!page || page.meeting.status !== "booked") return GONE;
  const origin = await bookingOrigin();
  const pushed = await pushCall(page.meeting, origin, settings.timezone);
  after(() =>
    tellPushed(page.meeting, pushed, { origin, timezone: settings.timezone }),
  );
  revalidatePath("/sales", "layout");
  return pushed.ok
    ? { ok: true, data: null }
    : wrong(`Google Calendar said: ${pushed.problem}`);
}

export type LeadChange =
  | {
      kind: "temperature" | "star" | "profile" | "campaign" | "owner";
      value: string;
    }
  | { kind: "stage"; value: string; fields: Record<string, string> };

export type BulkChange =
  LeadChange | { kind: "many"; changes: LeadChange[] } | { kind: "remove" };

function readChange(change: LeadChange): SalesResult<LeadChange> {
  if (change.kind === "owner" && !isUuid(change.value))
    return wrong("Pick someone from the sales team.");
  if (change.kind === "star" && !["on", "off"].includes(change.value))
    return wrong("Pick starred or not starred.");
  if (change.kind !== "stage") return { ok: true, data: change };
  const read = readStageFields(change.value, change.fields);
  return read.ok ? { ok: true, data: { ...change, fields: read.value } } : read;
}

export async function changeLeads(
  ids: string[],
  change: BulkChange,
): Promise<
  SalesResult<{ changed: number; failed: number; problem: string | null }>
> {
  const targets = ids.filter(isUuid).slice(0, 1000);
  if (!targets.length) return wrong("Pick some leads first.");
  if (change.kind === "remove")
    return saveAndTell("app_sales_bulk", { targets, change });
  if (change.kind !== "many") {
    const read = readChange(change);
    if (!read.ok) return read;
    return saveAndTell("app_sales_bulk", { targets, change: read.data });
  }
  if (!change.changes.length) return wrong("Pick what to change first.");
  const changes: LeadChange[] = [];
  for (const item of change.changes) {
    const read = readChange(item);
    if (!read.ok) return read;
    changes.push(read.data);
  }
  return saveAndTell("app_sales_bulk", {
    targets,
    change: { kind: "many", changes },
  });
}

export async function leadIds(
  filters: LeadFilters,
  sort: LeadSort,
  from: number,
  count: number,
): Promise<string[]> {
  const access = await getSalesAccess();
  if (!access.write) return [];
  const skip = Math.max(0, Math.floor(Number(from)) || 0);
  const take = Math.min(1000, Math.max(1, Math.floor(Number(count)) || 1));
  const order = sort in LEAD_SORTS ? sort : "newest";
  const { rows } = await getLeads(readFilterInput(filters), order, skip, take);
  return rows.map((lead) => lead.id);
}

export async function checkImport(
  rows: { url: string; id: string }[],
): Promise<ImportMatch[]> {
  const access = await getSalesAccess();
  if (!access.setup) return [];
  const picked = rows.slice(0, 1000);
  return importMatches(
    picked.map((row) => String(row.url)),
    picked.map((row) => cleanLinkedinId(String(row.id))),
  );
}

export async function importLeads(input: {
  batch: string;
  fileName: string;
  defaults: { profileId: string; campaignId: string; ownerId: string };
  rows: ImportRow[];
}): Promise<SalesResult<{ added: number; updated: number; skipped: number }>> {
  if (!isUuid(input.batch)) return GONE;
  const people = input.rows.slice(0, 1000).flatMap((row) => {
    const linkedinUrl = cleanLinkedin(row.linkedinUrl);
    return linkedinUrl && row.fullName.trim()
      ? [
          {
            ...row,
            linkedinUrl,
            linkedinId:
              cleanLinkedinId(row.linkedinId) || linkedinIdOf(linkedinUrl),
            companyLinkedinUrl: cleanLink(row.companyLinkedinUrl) ?? "",
            companyWebsite: cleanLink(row.companyWebsite) ?? "",
            line:
              Number.isInteger(row.line) && row.line > 0 && row.line < 1e6
                ? row.line
                : null,
            update: row.update === true,
          },
        ]
      : [];
  });
  return save("app_sales_import", {
    batch: input.batch,
    file_name: input.fileName.slice(0, 200) || "leads.csv",
    defaults: input.defaults,
    people,
  });
}

export async function saveSettings(
  input: Omit<SalesSettings, "host" | "jobsRanAt">,
) {
  if (!input.hostId || !isUuid(input.hostId))
    return wrong("Pick who takes the meetings.");
  if (!isTimezone(input.timezone)) return wrong("Pick a time zone.");
  if (![input.dayFrom, input.dayTo, input.digestTime].every(isClock))
    return wrong("Check the times.");
  if (input.dayFrom === input.dayTo)
    return wrong("The calendar has to open before it closes.");
  if (!input.workDays.length) return wrong("Pick at least one day.");
  return save("app_sales_save_settings", { payload: input });
}

export async function saveCampaign(
  id: string | null,
  input: { name: string },
): Promise<SalesResult<string>> {
  if (id && !isUuid(id)) return GONE;
  const target = id ?? randomUUID();
  const saved = await save("app_sales_save_campaign", {
    target,
    payload: { name: String(input.name).slice(0, 120) },
  });
  return saved.ok ? { ok: true, data: target } : saved;
}

export async function deleteCampaign(id: string): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  const gone = await write<string[]>("app_sales_delete_campaign", {
    target: id,
  });
  if (!gone.ok) return gone;
  const paths = (gone.data ?? []).filter(
    (path): path is string => typeof path === "string" && path.length > 0,
  );
  if (paths.length) {
    const supabase = await createClient();
    for (let at = 0; at < paths.length; at += 100)
      await supabase.storage
        .from(FILE_BUCKET)
        .remove(paths.slice(at, at + 100));
  }
  revalidatePath("/sales", "layout");
  return { ok: true, data: null };
}

export async function addProfile(name: string): Promise<SalesResult<string>> {
  const clean = String(name).trim().slice(0, 80);
  if (!clean) return wrong("Type the profile name.");
  return save<string>("app_sales_add_profile", { profile_name: clean });
}

export async function renameProfile(
  id: string,
  name: string,
): Promise<SalesResult> {
  if (!isUuid(id)) return GONE;
  const clean = String(name).trim().slice(0, 80);
  if (!clean) return wrong("Type the profile name.");
  const access = await getSalesAccess();
  if (!access.setup) return wrong("You do not have access to this.");
  const { profiles } = await getSalesOptions();
  const old = profiles.find((item) => item.id === id);
  if (!old) return GONE;
  if (
    profiles.some(
      (item) =>
        item.id !== id && item.name.toLowerCase() === clean.toLowerCase(),
    )
  )
    return wrong(`${clean} is already in the list.`);
  return save("app_sales_save_profile", {
    target: id,
    payload: {
      name: clean,
      linkedinUrl: old.linkedinUrl ?? "",
      region: old.region,
      industry: old.industry,
      offer: old.offer,
    },
  });
}

export async function archiveSetup(
  what: "profile" | "campaign",
  id: string,
  archived: boolean,
) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_archive_setup", { what, target: id, archived });
}

export async function setSalesAccess(
  id: string,
  access: { use: boolean; setup: boolean; review: boolean },
) {
  if (!isUuid(id)) return GONE;
  return save("app_sales_set_access", {
    target: id,
    can_use: access.use,
    can_setup: access.setup,
    can_review: access.review,
  });
}

export async function disconnectGoogle(): Promise<SalesResult> {
  const access = await getSalesAccess();
  if (!access.setup) return wrong("You do not have access to this.");
  const result = await removeGoogleLogin();
  if (!result.ok) return wrong("That did not save. Try again.");
  revalidatePath("/sales", "layout");
  return { ok: true, data: null };
}

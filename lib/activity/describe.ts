// Turns a line of the activity log (202701010005) into a sentence a person
// reads without knowing the database: "Hamna moved T-12 Fix login from
// In progress to Done".

export type ActivityRow = {
  id: number;
  at: string;
  actorId: string | null;
  actorName: string;
  outside: boolean;
  action: string;
  area: string;
  table: string;
  entityId: string;
  label: string;
  changes: Record<string, [unknown, unknown]>;
  details: Record<string, unknown>;
};

export type Names = Record<string, string>;

// What each table holds, in words: [one, many].
const NOUNS: Record<string, [string, string]> = {
  app_work_tasks: ["task", "tasks"],
  app_work_task_messages: ["task update", "task updates"],
  app_work_task_files: ["file on a task", "files on tasks"],
  app_work_task_people: ["person on a task", "people on tasks"],
  app_work_projects: ["task project", "task projects"],
  app_work_people: ["person in Tasks", "people in Tasks"],
  app_work_secrets: ["project key", "project keys"],
  app_work_project_clients: ["client on a project", "clients on projects"],
  app_work_onboarding: ["onboarding note", "onboarding notes"],
  app_work_project_marks: ["starred project", "starred projects"],
  app_sales_people: ["lead", "leads"],
  app_sales_meetings: ["sales meeting", "sales meetings"],
  app_sales_campaigns: ["sales campaign", "sales campaigns"],
  app_sales_files: ["sales file", "sales files"],
  app_sales_profiles: ["sales profile", "sales profiles"],
  app_sales_settings: ["Sales settings", "Sales settings"],
  app_sales_steps: ["sales step", "sales steps"],
  app_sales_imports: ["lead import", "lead imports"],
  app_sales_google: ["Sales calendar connection", "Sales calendar connections"],
  app_hiring_campaigns: ["hiring campaign", "hiring campaigns"],
  app_hiring_applications: ["application", "applications"],
  app_hiring_interviews: ["interview", "interviews"],
  app_hiring_bookings: ["interview invite", "interview invites"],
  app_hiring_hours: ["interview hours", "interview hours"],
  app_hiring_access: ["campaign access", "campaign accesses"],
  app_hiring_mail: ["email", "emails"],
  calendar_logins: ["Google Calendar", "Google Calendars"],
  hiring_mailbox: ["careers mailbox", "careers mailboxes"],
  app_clients: ["client", "clients"],
  app_client_users: ["client portal account", "client portal accounts"],
  app_client_contacts: ["client contact", "client contacts"],
  app_client_files: ["client file", "client files"],
  app_client_meetings: ["client meeting", "client meetings"],
  app_client_payments: ["client payment", "client payments"],
  app_projects: ["project", "projects"],
  app_project_members: ["project member", "project members"],
  app_project_links: ["project link", "project links"],
  app_project_credentials: ["project key", "project keys"],
  app_project_client_access: ["client access to a project", "client accesses"],
  app_project_financials: ["project's money details", "projects' money details"],
  app_project_idea_boards: ["idea board", "idea boards"],
  app_project_technical_details: ["technical details", "technical details"],
  app_project_work_boards: ["work board", "work boards"],
  app_env_groups: ["key group", "key groups"],
  app_env_files: ["key file", "key files"],
  app_env_group_grants: ["access to a key group", "accesses to key groups"],
  app_credential_secrets: ["project key", "project keys"],
  app_credential_grants: ["access to a key", "accesses to keys"],
  app_profiles: ["team member", "team members"],
  app_employment_private: ["employment details", "employment details"],
  app_documents: ["employee file", "employee files"],
  app_attendance: ["attendance day", "attendance days"],
  app_people_settings: ["people settings", "people settings"],
  app_weekly_reports: ["weekly report", "weekly reports"],
  app_channels: ["channel", "channels"],
  app_channel_messages: ["channel message", "channel messages"],
  app_channel_people: ["channel member", "channel members"],
  app_team_messages: ["chat message", "chat messages"],
  app_chat_removed: ["removed chat message", "removed chat messages"],
  app_announcements: ["announcement", "announcements"],
  app_contracts: ["contract", "contracts"],
  app_contract_revisions: ["contract version", "contract versions"],
  app_invoices: ["invoice", "invoices"],
  app_money: ["money entry", "money entries"],
  app_money_settings: ["money settings", "money settings"],
  app_booking_settings: ["booking settings", "booking settings"],
  app_booking_questions: ["booking question", "booking questions"],
  app_booking_blocks: ["blocked booking time", "blocked booking times"],
  app_meetings: ["booked call", "booked calls"],
  app_portfolio: ["portfolio item", "portfolio items"],
  app_portfolio_shots: ["portfolio image", "portfolio images"],
  cms_pages: ["website page", "website pages"],
  app_company_documents: ["company document", "company documents"],
  app_company_tags: ["company tag", "company tags"],
  app_confidential: ["confidential item", "confidential items"],
  app_confidential_tags: ["confidential tag", "confidential tags"],
  app_rule_book: ["rule", "rules"],
  app_private_notes: ["private note", "private notes"],
};

function humanTable(table: string): [string, string] {
  const found = NOUNS[table];
  if (found) return found;
  const words = table.replace(/^app_/, "").replace(/_/g, " ");
  return [words, `${words}s`];
}

const article = (noun: string) =>
  /^[aeiou]/i.test(noun) && !/^(one|user|uni)/i.test(noun) ? `an ${noun}` : `a ${noun}`;

// Field names into words.
const FIELDS: Record<string, string> = {
  person_id: "person",
  manager_id: "manager",
  profile_id: "person",
  task_date: "date",
  tab_access: "tab access",
  can_change: "interviewer rights",
  is_open: "open",
  is_active: "active",
  full_name: "name",
  cv_name: "CV",
  video_url: "video link",
  video_link: "recording link",
  link_titles: "link titles",
  expected_hours: "expected hours",
  project_id: "project",
  campaign_id: "campaign",
  application_id: "applicant",
  client_id: "client",
  interview_guide: "interview guide",
  interview_process: "interview process",
  invite_from: "invite sender",
  invite_subject: "invite subject",
  invite_body: "invite email",
  starts_at: "time",
  ends_at: "end time",
  due_date: "due date",
  work_type: "work type",
  about: "description",
};

export function fieldName(field: string) {
  return (
    FIELDS[field] ??
    field
      .replace(/_id$/, "")
      .replace(/^is_/, "")
      .replace(/_/g, " ")
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

// Every id inside a line, to look up its name once for the whole page.
export function idsIn(rows: ActivityRow[]) {
  const found = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === "string" && UUID.test(value)) found.add(value);
    else if (Array.isArray(value)) value.forEach(visit);
  };
  for (const row of rows) {
    for (const pair of Object.values(row.changes ?? {})) visit(pair);
    for (const value of Object.values(row.details ?? {})) visit(value);
  }
  return [...found].slice(0, 500);
}

// "in_progress" and "done" read as "In progress" and "Done".
const words = (value: string) =>
  value.length < 30 && /^[a-z]+(_[a-z]+)*$/.test(value)
    ? value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
    : value;

export function valueText(value: unknown, names: Names): string {
  if (value === null || value === undefined || value === "") return "nothing";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (UUID.test(value)) return names[value] ?? "someone or something removed";
    if (DATE.test(value))
      return new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    if (STAMP.test(value)) {
      const at = new Date(value);
      const day = at.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Karachi",
      });
      const time = at.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Karachi",
      });
      return `${day}, ${time}`;
    }
    const text = words(value);
    return text.length > 120 ? `${text.slice(0, 117)}...` : text;
  }
  if (Array.isArray(value)) {
    if (!value.length) return "nothing";
    const shown = value.slice(0, 4).map((item) => valueText(item, names));
    return value.length > 4 ? `${shown.join(", ")} and ${value.length - 4} more` : shown.join(", ");
  }
  if (typeof value === "object") {
    const pairs = Object.entries(value as Record<string, unknown>);
    if (!pairs.length) return "nothing";
    // A question on the apply form.
    const asked = value as { text?: unknown; required?: unknown };
    if (typeof asked.text === "string" && typeof asked.required === "boolean")
      return asked.required ? asked.text : `${asked.text} (optional)`;
    if (pairs.length <= 8 && pairs.every(([, item]) => item === null || typeof item !== "object"))
      return pairs
        .map(([key, item]) => `${fieldName(key)}: ${valueText(item, names)}`)
        .join(", ");
  }
  return "some details";
}

function device(agent: string) {
  if (!agent) return "";
  const what = /iPhone/i.test(agent)
    ? "an iPhone"
    : /iPad/i.test(agent)
      ? "an iPad"
      : /Android/i.test(agent)
        ? "an Android phone"
        : /Macintosh|Mac OS/i.test(agent)
          ? "a Mac"
          : /Windows/i.test(agent)
            ? "a Windows computer"
            : /Linux/i.test(agent)
              ? "a Linux computer"
              : "";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Chrome\//.test(agent)
      ? "Chrome"
      : /Firefox\//.test(agent)
        ? "Firefox"
        : /Safari\//.test(agent)
          ? "Safari"
          : "";
  if (!what && !browser) return "";
  return ` on ${what || "a browser"}${browser && what ? `, ${browser}` : ""}`;
}

const AUDIT: Record<string, string> = {
  "credential.created": "added a project key",
  "credential.secret_copied": "copied a project key",
  "credential.access_granted": "gave someone access to a project key",
  "credential.access_revoked": "took away someone's access to a project key",
  "credential.access_level_changed": "changed someone's access to a project key",
  "client.signed_in": "signed in to the client portal",
  "client.portal_viewed": "opened the client portal",
  "client.password_set": "set their client portal password",
  "client.idea_board_saved": "saved an idea board in the client portal",
  "client.item_ticked": "ticked an item in the client portal",
  "member.activated": "activated a team account",
  "project.created": "created a project",
  "project.updated": "changed a project",
  "project.lead_changed": "changed a project's lead",
  "project.status_changed": "changed a project's status",
  "project.member_added": "added someone to a project",
  "project.member_removed": "removed someone from a project",
  "project.member_restored": "brought someone back to a project",
  create: "added a project link",
};

// The thing a line is about, in words: its name, or the names it points to.
function subject(row: ActivityRow, names: Names) {
  if (row.label) return `“${row.label}”`;
  const pointed = Object.entries(row.changes ?? {})
    .filter(([field]) => field.endsWith("_id") && field !== "created_by")
    .map(([, pair]) => pair[1] ?? pair[0])
    .filter((value): value is string => typeof value === "string" && UUID.test(value))
    .map((value) => names[value])
    .filter(Boolean);
  return pointed.length ? `(${pointed.slice(0, 3).join(", ")})` : "";
}

const after = (row: ActivityRow, field: string) => row.changes?.[field]?.[1];

export type Sentence = { who: string; text: string };

export function describe(row: ActivityRow, names: Names): Sentence {
  const who = row.actorName || "The system";
  const [one, many] = humanTable(row.table);
  const thing = subject(row, names);
  const count = Number(row.details?.count ?? 0);

  switch (row.action) {
    case "signed_in":
      return { who, text: `signed in${device(String(row.details?.device ?? ""))}` };
    case "opened":
      return { who, text: `opened ${row.label || one}` };
    case "emailed":
      return {
        who,
        text: `emailed ${valueText(after(row, "candidate_email"), names)}${
          row.label ? `: “${row.label}”` : ""
        }`,
      };
    case "connected":
      return {
        who,
        text:
          row.table === "hiring_mailbox"
            ? `connected the careers mailbox (${valueText(after(row, "account_email"), names)})`
            : `connected their Google Calendar (${valueText(after(row, "account_email"), names)})`,
      };
    case "disconnected":
      return {
        who,
        text:
          row.table === "hiring_mailbox"
            ? "disconnected the careers mailbox"
            : "disconnected their Google Calendar",
      };
  }

  if (count > 1) {
    const examples = Array.isArray(row.details?.examples)
      ? (row.details.examples as string[]).filter(Boolean).slice(0, 3)
      : [];
    const verb = row.action === "added" ? "added" : row.action === "removed" ? "deleted" : "changed";
    return {
      who,
      text: `${verb} ${count.toLocaleString("en-GB")} ${many}${
        examples.length ? ` (${examples.join(", ")}${count > examples.length ? "..." : ""})` : ""
      }`,
    };
  }

  if (row.action === "added") {
    if (row.table === "app_hiring_applications" && !row.actorId)
      return {
        who: row.label || "Someone",
        text: `applied${
          after(row, "campaign_id") ? ` for ${valueText(after(row, "campaign_id"), names)}` : ""
        } on the careers page`,
      };
    if (row.table === "app_work_task_messages")
      return {
        who,
        text: `posted on ${valueText(after(row, "task_id"), names)}: “${valueText(after(row, "body"), names)}”`,
      };
    if (row.table === "app_hiring_interviews")
      return {
        who,
        text: `added an interview for ${valueText(after(row, "application_id"), names)}${
          after(row, "score") ? `, score ${after(row, "score")}/10` : ""
        }`,
      };
    if (row.table === "app_hiring_bookings")
      return {
        who,
        text: `invited ${valueText(after(row, "application_id"), names)} to an interview with ${valueText(after(row, "interviewer_name"), names)}`,
      };
    if (row.table === "app_hiring_access")
      return {
        who,
        text: `gave ${valueText(after(row, "profile_id") ?? after(row, "client_user_id"), names)} access to ${valueText(after(row, "campaign_id"), names)}`,
      };
    if (row.table === "app_hiring_hours")
      return {
        who,
        text: `set interview hours for ${valueText(after(row, "campaign_id"), names)}`,
      };
    return { who, text: `added ${article(one)}${thing ? ` ${thing}` : ""}` };
  }

  if (row.table === "app_hiring_hours")
    return {
      who,
      text: row.action === "removed" ? "removed their interview hours" : "changed their interview hours",
    };
  if (row.action === "removed")
    return { who, text: `deleted ${article(one)}${thing ? ` ${thing}` : ""}` };

  if (row.action === "changed") {
    const fields = Object.keys(row.changes ?? {});
    const of = `${one}${thing ? ` ${thing}` : ""}`;
    if (row.table === "app_hiring_bookings" && after(row, "status") === "booked")
      return { who, text: `picked a time for their interview: ${valueText(after(row, "starts_at"), names)}` };
    if (row.table === "app_hiring_bookings" && after(row, "status") === "cancelled")
      return { who, text: "cancelled an interview" };
    if (fields.length === 1) {
      const [field] = fields;
      const [was, now] = row.changes[field];
      const masked = was === "(hidden)" || now === "(hidden)";
      if (masked) return { who, text: `changed a hidden value of the ${of}` };
      if (field === "status")
        return {
          who,
          text: `moved the ${of} from ${valueText(was, names)} to ${valueText(now, names)}`,
        };
      return {
        who,
        text: `changed the ${fieldName(field)} of the ${of} from ${valueText(was, names)} to ${valueText(now, names)}`,
      };
    }
    if (
      fields.every((field) =>
        row.changes[field].some((value) => value === "(hidden)"),
      )
    )
      return { who, text: `changed the hidden values of the ${of}` };
    const listed = fields.slice(0, 3).map(fieldName);
    return {
      who,
      text: `changed the ${of}: ${listed.join(", ")}${fields.length > 3 ? ` and ${fields.length - 3} more` : ""}`,
    };
  }

  // Older audit lines.
  const known = AUDIT[row.action];
  return {
    who,
    text: `${known ?? row.action.replace(/[._]/g, " ")}${row.label ? ` “${row.label}”` : ""}`,
  };
}

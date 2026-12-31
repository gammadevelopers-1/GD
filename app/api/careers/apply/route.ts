import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";

import { hashIp } from "@/lib/audit/rate-limit";
import {
  CV_MAX,
  CV_MIME,
  checkCvFile,
  cvTypeOf,
  fileSize,
  parseApplication,
  type ApplyField,
  type ApplyInput,
} from "@/lib/hiring/fields";
import {
  CV_BUCKET,
  cleanFileName,
  clientIp,
  formTokenProblem,
  sniffCv,
} from "@/lib/hiring/server";
import { pushNews } from "@/lib/notifications/push";
import { sendEmailQuietly } from "@/lib/notifications/send";
import { configuredOrigin } from "@/lib/site/origin";
import {
  adminConfigured,
  adminRpc,
  removeStoragePaths,
  uploadStorageObject,
} from "@/lib/supabase/admin";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The CV plus the fields, with room to spare under the host's 4.5 MB limit.
const BODY_MAX = CV_MAX + 256 * 1024;

const TRY_AGAIN = "Your application did not go through. Try again in a minute.";

const REFUSED: Record<
  string,
  { error: string; field?: ApplyField; status: number }
> = {
  missing: { error: "This role is no longer on the site.", status: 404 },
  closed: {
    error: "This role is closed now, so it takes no new applications.",
    status: 409,
  },
  duplicate: {
    error:
      "You have already applied for this role with this email. We have your CV.",
    field: "email",
    status: 409,
  },
  answer: {
    error: "Answer the question before you send.",
    field: "note",
    status: 400,
  },
  busy: {
    error:
      "Too many applications came from your network just now. Try again in an hour.",
    status: 429,
  },
};

function fail(error: string, status: number, field?: ApplyField) {
  return NextResponse.json({ ok: false, error, field }, { status });
}

// Someone or something we chose to ignore. Answered as though it worked:
// telling a bot it was caught only teaches whoever wrote it what to change.
const quietOk = () => NextResponse.json({ ok: true });

export async function POST(req: Request) {
  const length = Number(req.headers.get("content-length") ?? "0");
  if (!length || length > BODY_MAX)
    return fail("Your CV can be up to 4 MB.", 413, "cv");
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data"))
    return fail("Bad request.", 400);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Bad request.", 400);
  }

  // Off-screen and hidden from people: only a bot fills it in.
  const trap = form.get("website");
  if (typeof trap === "string" && trap.trim()) return quietOk();

  const campaignId = String(form.get("campaign") ?? "");
  if (!isUuid(campaignId))
    return fail("This role is no longer on the site.", 404);

  const token = formTokenProblem(campaignId, form.get("token"));
  if (token === "fast") return quietOk();
  if (token === "old")
    return fail(
      "This page was open for a long time. Reload it and send again.",
      400,
    );
  if (token) return fail("Reload the page and send again.", 400);

  const raw: Record<string, unknown> = {};
  for (const key of [
    "fullName",
    "email",
    "phone",
    "city",
    "link",
    "note",
  ] as const)
    raw[key] = form.get(key);
  const parsed = parseApplication(raw);
  if (!parsed.ok) return fail(parsed.error, 400, parsed.field);

  const file = form.get("cv");
  if (!(file instanceof File)) return fail("Attach your CV.", 400, "cv");
  const fileProblem = checkCvFile(file);
  if (fileProblem) return fail(fileProblem, 400, "cv");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffCv(bytes);
  // The name says PDF or Word, so the contents must agree (either Word
  // format is fine under either Word name).
  const named = cvTypeOf(file.name);
  const word = (value: string | null) => value === "doc" || value === "docx";
  if (!type || (type !== named && !(word(type) && word(named))))
    return fail(
      "That file does not open as a PDF or Word document. Export your CV again and attach it.",
      400,
      "cv",
    );

  if (!adminConfigured()) return fail(TRY_AGAIN, 503);

  const ipHash = hashIp(clientIp(req));
  const check = await adminRpc("app_hiring_check", {
    campaign: campaignId,
    ip: ipHash,
    applicant: parsed.value.email,
  });
  if (!check.ok) return fail(TRY_AGAIN, 502);
  const verdict = String(check.data);
  if (verdict !== "ok") {
    const refused = REFUSED[verdict];
    return refused
      ? fail(refused.error, refused.status, refused.field)
      : fail(TRY_AGAIN, 502);
  }

  const path = `${campaignId}/${randomUUID()}.${type}`;
  if (!(await uploadStorageObject(CV_BUCKET, path, bytes, CV_MIME[type])))
    return fail(TRY_AGAIN, 502);

  const cvName = cleanFileName(file.name, type);
  const filed = await adminRpc("app_hiring_apply", {
    payload: {
      campaign_id: campaignId,
      full_name: parsed.value.fullName,
      email: parsed.value.email,
      phone: parsed.value.phone,
      city: parsed.value.city,
      link: parsed.value.link,
      note: parsed.value.note,
      cv_path: path,
      cv_name: cvName,
      cv_size: bytes.byteLength,
      cv_type: type,
      ip_hash: ipHash,
      user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300),
    },
  });

  if (!filed.ok) {
    await removeStoragePaths(CV_BUCKET, [path]);
    const code = /hiring_(\w+)/.exec(filed.message)?.[1] ?? "";
    const refused = REFUSED[code];
    return refused
      ? fail(refused.error, refused.status, refused.field)
      : fail(TRY_AGAIN, 502);
  }

  const result = filed.data as {
    id: string;
    campaign_id: string;
    title: string;
    question: string;
    emails: string[];
  };

  after(async () => {
    await pushNews().catch(() => null);
    if (!result.emails?.length) return;
    const mail = applicationEmail(parsed.value, {
      role: result.title,
      question: result.question,
      cvName,
      cvSize: bytes.byteLength,
      link: `${configuredOrigin() ?? ""}/hiring/${result.campaign_id}`,
    });
    const sent = await sendEmailQuietly({
      to: result.emails,
      subject: mail.subject,
      body: mail.body,
      replyTo: parsed.value.email,
      fromName: "Gamma Developers Hiring",
    });
    if (sent.sent)
      await adminRpc("app_hiring_notified", { application: result.id });
    else if (process.env.NODE_ENV !== "production")
      console.warn("[careers] application stored but not mailed", sent.reason);
  });

  return NextResponse.json({ ok: true });
}

function applicationEmail(
  person: ApplyInput,
  {
    role,
    question,
    cvName,
    cvSize,
    link,
  }: {
    role: string;
    question: string;
    cvName: string;
    cvSize: number;
    link: string;
  },
) {
  const lines = [
    `${person.fullName} applied for ${role}.`,
    "",
    `Name: ${person.fullName}`,
    `Email: ${person.email}`,
    `Phone: ${person.phone}`,
    person.city ? `City: ${person.city}` : null,
    person.link ? `Link: ${person.link}` : null,
    `CV: ${cvName} (${fileSize(cvSize)})`,
    person.note
      ? [
          "",
          question ? `Their answer to: ${question}` : "Their note:",
          person.note,
        ].join("\n")
      : null,
    "",
    `Open it in the dashboard to read the CV: ${link}`,
    "",
    "Reply to this email to answer them.",
  ];
  return {
    subject: `New application: ${person.fullName} for ${role}`,
    body: lines.filter((line) => line !== null).join("\n"),
  };
}

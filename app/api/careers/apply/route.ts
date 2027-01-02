import { after, NextResponse } from "next/server";

import { hashIp } from "@/lib/audit/rate-limit";
import {
  ANSWER_NEEDED,
  checkCvFile,
  fileSize,
  LAHORE_ONLY,
  PAKISTAN_ONLY,
  parseAnswers,
  parseApplication,
  type ApplyAnswer,
  type ApplyField,
  type ApplyInput,
  type SentAnswer,
} from "@/lib/hiring/fields";
import {
  CV_BUCKET,
  CV_LOST,
  cleanFileName,
  clientIp,
  fileCv,
  isUploadedCv,
  NOT_A_CV,
  readUploadedCv,
  sniffCv,
  sweepIncoming,
} from "@/lib/hiring/server";
import { pushNews } from "@/lib/notifications/push";
import { finish } from "@/lib/booking/email";
import { sendEmailQuietly } from "@/lib/notifications/send";
import { configuredOrigin } from "@/lib/site/origin";
import {
  adminConfigured,
  adminRpc,
  removeStoragePaths,
} from "@/lib/supabase/admin";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The old way, with the CV inside the request, stays for pages opened
// before big uploads came in: the host caps a request at 4.5 MB.
const INLINE_MAX = 4 * 1024 * 1024 + 256 * 1024;
const FIELDS = ["fullName", "email", "phone", "city", "link", "note"] as const;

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
  answer: {
    // The form checks first, so this page is older than the question.
    error: `${ANSWER_NEEDED} If you cannot see it, refresh the page.`,
    status: 400,
  },
  busy: {
    error:
      "Too many applications came from your network just now. Try again in an hour.",
    status: 429,
  },
  abroad: { error: PAKISTAN_ONLY, field: "phone", status: 400 },
  city: { error: LAHORE_ONLY, field: "city", status: 400 },
};

function fail(error: string, status: number, field?: ApplyField) {
  return NextResponse.json({ ok: false, error, field }, { status });
}

type Sent = {
  campaignId: string;
  raw: Record<string, unknown>;
  // Null from a page opened before campaigns had many questions.
  answers: SentAnswer[] | null;
  fileName: string;
  // Already in storage (incoming/<id>), or inside the request.
  upload: string | null;
  inline: File | null;
};

async function readRequest(req: Request): Promise<Sent | null> {
  const kind = req.headers.get("content-type") ?? "";
  if (kind.startsWith("application/json")) {
    const body = (await req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) return null;
    const raw: Record<string, unknown> = {};
    for (const key of FIELDS) raw[key] = body[key];
    return {
      campaignId: String(body.campaign ?? ""),
      raw,
      answers: Array.isArray(body.answers) ? parseAnswers(body.answers) : null,
      fileName: String(body.fileName ?? "CV").slice(0, 200),
      upload: typeof body.upload === "string" ? body.upload : null,
      inline: null,
    };
  }
  if (!kind.startsWith("multipart/form-data")) return null;
  const length = Number(req.headers.get("content-length") ?? "0");
  if (!length || length > INLINE_MAX) return null;
  const form = await req.formData().catch(() => null);
  if (!form) return null;
  const raw: Record<string, unknown> = {};
  for (const key of FIELDS) raw[key] = form.get(key);
  const file = form.get("cv");
  return {
    campaignId: String(form.get("campaign") ?? ""),
    raw,
    answers: null,
    fileName: file instanceof File ? file.name : "CV",
    upload: null,
    inline: file instanceof File ? file : null,
  };
}

export async function POST(req: Request) {
  // Everyone gets in (Ghulam, 1 Jan 2027): no bot traps, no page timer. The
  // only guard is the spam limit in app_hiring_check.
  const sent = await readRequest(req);
  if (!sent) return fail("Bad request.", 400);
  const { campaignId } = sent;
  if (!isUuid(campaignId))
    return fail("This role is no longer on the site.", 404);

  const parsed = parseApplication(sent.raw);
  if (!parsed.ok) return fail(parsed.error, 400, parsed.field);

  let bytes: Uint8Array | null = null;
  if (sent.inline) {
    const fileProblem = checkCvFile(sent.inline);
    if (fileProblem) return fail(fileProblem, 400, "cv");
    bytes = new Uint8Array(await sent.inline.arrayBuffer());
  } else if (isUploadedCv(sent.upload)) {
    bytes = await readUploadedCv(sent.upload);
    if (!bytes) return fail(CV_LOST, 400, "cv");
  }
  if (!bytes?.byteLength) return fail("Attach your CV.", 400, "cv");
  const incoming = sent.upload;

  // What the file really is decides, whatever its name says.
  const type = sniffCv(bytes);
  if (!type) {
    if (incoming) await removeStoragePaths(CV_BUCKET, [incoming]);
    return fail(NOT_A_CV, 400, "cv");
  }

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

  // Filed under the campaign with its real type; the uploaded copy goes.
  const path = await fileCv(campaignId, bytes, type, incoming);
  if (!path) return fail(TRY_AGAIN, 502);

  const cvName = cleanFileName(sent.fileName, type);
  const filed = await adminRpc("app_hiring_apply", {
    payload: {
      campaign_id: campaignId,
      full_name: parsed.value.fullName,
      email: parsed.value.email,
      phone: parsed.value.phone,
      city: parsed.value.city,
      link: parsed.value.link,
      note: parsed.value.note,
      ...(sent.answers ? { answers: sent.answers } : null),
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
    answers: ApplyAnswer[] | null;
    replaced_cv: string | null;
    emails: string[];
  };

  after(async () => {
    // Sent again: the older CV is replaced, so its file goes.
    if (result.replaced_cv)
      await removeStoragePaths(CV_BUCKET, [result.replaced_cv]).catch(
        () => null,
      );
    await sweepIncoming().catch(() => null);
    await pushNews().catch(() => null);
    if (!result.emails?.length) return;
    const mail = applicationEmail(parsed.value, {
      again: Boolean(result.replaced_cv),
      role: result.title,
      answers:
        result.answers ??
        (parsed.value.note
          ? [
              {
                question: result.question || "Their note",
                answer: parsed.value.note,
              },
            ]
          : []),
      cvName,
      cvSize: bytes.byteLength,
      origin: configuredOrigin(),
      place: `/hiring/${result.campaign_id}/${result.id}`,
    });
    const sent = await sendEmailQuietly({
      to: result.emails,
      ...mail,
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
    again,
    role,
    answers,
    cvName,
    cvSize,
    origin,
    place,
  }: {
    again: boolean;
    role: string;
    answers: ApplyAnswer[];
    cvName: string;
    cvSize: number;
    origin: string | null;
    place: string;
  },
) {
  const heading = `${person.fullName} ${again ? "applied again" : "applied"} for ${role}`;
  return finish(
    `${again ? "Updated" : "New"} application: ${person.fullName} for ${role}`,
    {
      origin,
      preheader: `${person.email}, ${person.phone}`,
      eyebrow: "Hiring",
      heading,
      intro: [
        ...(again
          ? ["Their newer details and CV replace the older ones."]
          : []),
        "Reply to this email to answer them.",
      ],
      when: null,
      rows: [
        { label: "Email", value: person.email, href: `mailto:${person.email}` },
        { label: "Phone", value: person.phone },
        ...(person.city ? [{ label: "City", value: person.city }] : []),
        ...(person.link
          ? [
              {
                label: "Link",
                value: person.link,
                href: /^https?:/i.test(person.link) ? person.link : undefined,
              },
            ]
          : []),
        { label: "CV", value: `${cvName} (${fileSize(cvSize)})` },
        ...answers.map((item) => ({
          label: item.question,
          value: item.answer,
        })),
      ],
      button: origin
        ? { label: "Open the application", href: `${origin}${place}` }
        : null,
      links: [],
      quiet: null,
    },
  );
}

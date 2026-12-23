import "server-only";

import type { Viewer } from "@/data/auth";
import { MEMBER_COLUMNS, toMember, type TeamMember } from "@/data/team";
import { createClient } from "@/lib/supabase/server";
import type { EmployeeRecord, FileKind } from "@/lib/team/employee";

export type Employee = TeamMember & { record: EmployeeRecord };

export type EmployeeFile = {
  id: string;
  kind: FileKind;
  fileName: string;
  mimeType: string | null;
  url: string | null;
  month: string | null;
  paid: number | null;
};

export type EmployeeDetail = Employee & {
  keepsAttendance: boolean;
  workDays: number[] | null;
  files: EmployeeFile[];
};

export const DOCUMENTS_BUCKET = "app-private-documents";

const PROFILE_COLUMNS = `${MEMBER_COLUMNS}, job_title, phone`;
const PRIVATE_COLUMNS =
  "profile_id, start_date, salary_amount, cnic, bank_account_title, bank_account_number, bank_name, leaves_per_year, keeps_attendance, work_days";

type Row = Record<string, unknown>;

const text = (value: unknown) => (value ? String(value) : null);
const number = (value: unknown) =>
  value === null || value === undefined ? null : Number(value);

function toEmployee(profile: Row, details: Row): Employee {
  return {
    ...toMember(profile),
    record: {
      jobTitle: text(profile.job_title),
      phone: text(profile.phone),
      cnic: text(details.cnic),
      startDate: text(details.start_date),
      salaryAmount: number(details.salary_amount),
      leavesPerYear: number(details.leaves_per_year),
      bankAccountTitle: text(details.bank_account_title),
      bankName: text(details.bank_name),
      bankAccountNumber: text(details.bank_account_number),
    },
  };
}

function kindOf(row: Row): FileKind {
  if (row.salary_month) return "salary";
  if (row.document_type === "id") return "cnic";
  return row.document_type === "contract" ? "agreement" : "other";
}

export async function getEmployees(viewer: Viewer): Promise<Employee[]> {
  if (viewer.role !== "owner") return [];
  const supabase = await createClient();
  const [profiles, details] = await Promise.all([
    supabase.from("app_profiles").select(PROFILE_COLUMNS).order("full_name"),
    supabase.from("app_employment_private").select(PRIVATE_COLUMNS),
  ]);
  if (profiles.error || details.error)
    throw new Error("The employees could not be loaded.");
  const byId = new Map(
    details.data.map((row) => [String(row.profile_id), row as Row]),
  );
  return profiles.data.map((row) =>
    toEmployee(row, byId.get(String(row.id)) ?? {}),
  );
}

export async function getEmployee(
  profileId: string,
  viewer: Viewer,
): Promise<EmployeeDetail | null> {
  if (viewer.role !== "owner") return null;
  const supabase = await createClient();
  const [profile, details, documents] = await Promise.all([
    supabase
      .from("app_profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", profileId)
      .maybeSingle(),
    supabase
      .from("app_employment_private")
      .select(PRIVATE_COLUMNS)
      .eq("profile_id", profileId)
      .maybeSingle(),
    supabase
      .from("app_documents")
      .select(
        "id, document_type, file_name, storage_path, mime_type, salary_month, salary_paid",
      )
      .eq("profile_id", profileId)
      .is("archived_at", null)
      .order("created_at"),
  ]);
  if (profile.error || details.error || documents.error)
    throw new Error("The employee could not be loaded.");
  if (!profile.data) return null;

  const paths = documents.data.map((row) => String(row.storage_path));
  const signed = paths.length
    ? await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .createSignedUrls(paths, 60 * 60)
    : null;
  const urls = new Map(
    (signed?.data ?? []).map((item) => [item.path, item.signedUrl]),
  );

  const person = toEmployee(profile.data, details.data ?? {});
  return {
    ...person,
    keepsAttendance:
      (details.data?.keeps_attendance as boolean | null | undefined) ??
      person.role !== "owner",
    workDays: (details.data?.work_days as number[] | null | undefined) ?? null,
    files: documents.data.map((row) => ({
      id: String(row.id),
      kind: kindOf(row),
      fileName: String(row.file_name),
      mimeType: text(row.mime_type),
      url: urls.get(String(row.storage_path)) || null,
      month: row.salary_month ? String(row.salary_month).slice(0, 7) : null,
      paid: number(row.salary_paid),
    })),
  };
}

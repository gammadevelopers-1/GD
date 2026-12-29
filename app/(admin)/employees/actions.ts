"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireTab } from "@/data/auth";
import { DOCUMENTS_BUCKET } from "@/data/employees";
import { areWorkDays, type PeopleSettings } from "@/lib/attendance/days";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";
import { isUuid } from "@/lib/projects/validation";
import { signStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  checkEmployee,
  FILE_KINDS,
  type EmployeeErrors,
  type EmployeeValues,
  type FileKind,
} from "@/lib/team/employee";
import { toTeamRole } from "@/lib/team/records";

const FILE_MAX = 10 * 1024 * 1024;
const PICTURES = ["image/png", "image/jpeg", "image/webp"];
const TYPE_OF: Record<FileKind, string> = {
  cnic_front: "id",
  cnic_back: "id",
  agreement: "contract",
  // The proof that the agreement was signed.
  evidence: "certificate",
  salary: "other",
  other: "other",
};

function refresh(profileId: string) {
  revalidatePath("/employees");
  revalidatePath("/attendance");
  revalidatePath(`/employees/${profileId}`);
}

export async function saveEmployee(
  profileId: string,
  values: EmployeeValues,
  keepsAttendance: boolean,
  workDays: number[] | null,
): Promise<SimpleFormState & { errors?: EmployeeErrors }> {
  await requireTab("employees");
  if (!isUuid(profileId)) return formError("That person was not found.");
  const supabase = await createClient();
  const { data: person } = await supabase
    .from("app_profiles")
    .select("role, member_type")
    .eq("id", profileId)
    .maybeSingle();
  if (!person) return formError("That person was not found.");
  const { errors, record } = checkEmployee(
    toTeamRole(person.role, person.member_type),
    values,
  );
  if (Object.keys(errors).length)
    return { ...formError("Check the form."), errors };
  if (workDays && !areWorkDays(workDays))
    return formError("Choose at least one working day.");

  const { error: detailsError } = await supabase
    .from("app_employment_private")
    .upsert(
      {
        profile_id: profileId,
        start_date: record.startDate,
        salary_amount: record.salaryAmount,
        cnic: record.cnic,
        bank_account_title: record.bankAccountTitle,
        bank_account_number: record.bankAccountNumber,
        bank_name: record.bankName,
        leaves_per_year: record.leavesPerYear,
        keeps_attendance: Boolean(keepsAttendance),
        work_days: workDays && [...new Set(workDays)].sort(),
        available_from: record.availableFrom,
      },
      { onConflict: "profile_id" },
    );
  if (detailsError) return formError("Those details could not be saved.");

  const { data, error } = await supabase
    .from("app_profiles")
    .update({ job_title: record.jobTitle, phone: record.phone })
    .eq("id", profileId)
    .select("id");
  if (error || !data.length)
    return formError("The job title and phone could not be saved.");

  refresh(profileId);
  return formSuccess("Saved.");
}

type NewFile = {
  profileId: string;
  kind: FileKind;
  month?: string;
  name: string;
  type: string;
  size: number;
};

function fileProblem({ profileId, kind, month, type, size }: NewFile) {
  if (!isUuid(profileId)) return "That person was not found.";
  if (!FILE_KINDS.includes(kind)) return "That file has no place.";
  if (kind === "salary" && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month ?? ""))
    return "Choose the month.";
  if (!size) return "Choose a file first.";
  if (size > FILE_MAX) return "Files can be up to 10MB.";
  if (type !== "application/pdf" && !PICTURES.includes(type))
    return "Use a PDF, PNG, JPEG or WebP file.";
  if (kind === "agreement" && type !== "application/pdf")
    return "The agreement must be a PDF.";
  return null;
}

// The browser sends the file straight to storage with the link from here.
export async function startEmployeeUpload(
  file: NewFile,
): Promise<
  | { ok: true; data: { path: string; url: string } }
  | { ok: false; error: string }
> {
  await requireTab("employees");
  const problem = fileProblem(file);
  if (problem) return { ok: false, error: problem };
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
  const path = `${file.profileId}/${randomUUID()}-${safeName}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data)
    return { ok: false, error: "The upload could not start. Try again." };
  return { ok: true, data: { path, url: data.signedUrl } };
}

export async function addEmployeeFile(
  file: NewFile & { path: string },
): Promise<SimpleFormState> {
  const viewer = await requireTab("employees");
  const problem = fileProblem(file);
  if (problem) return formError(problem);
  const { profileId, kind, month, path } = file;

  const supabase = await createClient();
  const { data: used } = await supabase
    .from("app_documents")
    .select("id")
    .eq("storage_path", path)
    .limit(1);
  if (
    !String(path).startsWith(`${profileId}/`) ||
    used?.length !== 0 ||
    !(await signStoragePaths(DOCUMENTS_BUCKET, [path], 60))[path]
  )
    return formError("The file could not be uploaded.");

  let paid: number | null = null;
  if (kind === "salary") {
    const { data } = await supabase
      .from("app_employment_private")
      .select("salary_amount")
      .eq("profile_id", profileId)
      .maybeSingle();
    paid = data?.salary_amount ?? null;
  }

  const { error } = await supabase.from("app_documents").insert({
    profile_id: profileId,
    document_type: TYPE_OF[kind],
    file_name: file.name.slice(0, 200),
    storage_path: path,
    mime_type: file.type,
    size_bytes: file.size,
    uploaded_by: viewer.id,
    ...(kind === "salary"
      ? { salary_month: `${month}-01`, salary_paid: paid }
      : null),
    ...(kind === "cnic_front" || kind === "cnic_back"
      ? { cnic_side: kind === "cnic_front" ? "front" : "back" }
      : null),
  });
  if (error) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]);
    return formError(
      error.code === "23505"
        ? `That ${kind === "salary" ? "month" : "side"} already has a picture. Remove it first.`
        : "The file could not be saved.",
    );
  }

  refresh(profileId);
  return formSuccess("File added.");
}

export async function removeEmployeeFile(
  profileId: string,
  fileId: string,
): Promise<SimpleFormState> {
  await requireTab("employees");
  if (!isUuid(profileId) || !isUuid(fileId))
    return formError("That file was not found.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_documents")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", fileId)
    .eq("profile_id", profileId);
  if (error) return formError("The file could not be removed.");
  refresh(profileId);
  return formSuccess("File removed.");
}

export async function savePeopleSettings(
  settings: PeopleSettings,
): Promise<SimpleFormState> {
  await requireTab("employees");
  const { leavesPerYear, salaryDay, dayStarts, dayEnds } = settings;
  const workDays = [...new Set(settings.workDays)].sort();
  const between = (value: number, low: number, high: number) =>
    Number.isInteger(value) && value >= low && value <= high;

  if (!between(leavesPerYear, 0, 365))
    return formError("Leaves must be a number from 0 to 365.");
  if (salaryDay !== null && !between(salaryDay, 1, 31))
    return formError("The salary date must be from 1 to 31.");
  if (!areWorkDays(workDays))
    return formError("Choose at least one working day.");
  if (![dayStarts, dayEnds].every((time) => /^\d{2}:\d{2}$/.test(time)))
    return formError("Choose when the working day starts and ends.");
  if (dayStarts >= dayEnds)
    return formError("The working day must end after it starts.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("app_people_settings")
    .update({
      leaves_per_year: leavesPerYear,
      salary_day: salaryDay,
      work_days: workDays,
      day_starts: dayStarts,
      day_ends: dayEnds,
    })
    .eq("id", true);
  if (error) return formError("That could not be saved.");
  for (const path of ["/settings", "/employees", "/attendance", "/performance"])
    revalidatePath(path);
  return formSuccess("Saved.");
}

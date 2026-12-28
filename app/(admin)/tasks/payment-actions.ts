"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { requireRole } from "@/data/auth";
import { getProjectClients } from "@/data/project-clients";
import { getWorkProject } from "@/data/work";
import { bookingOrigin } from "@/lib/booking/notify";
import { paymentEmail } from "@/lib/clients/letters";
import { mailClient } from "@/lib/clients/mail";
import { isCurrency, readAmount, type Currency } from "@/lib/company/money";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const FAILED = "It was not saved. Try again.";

const COLUMNS = "project_id, title, amount, currency, due_on, note";

type Letter = {
  project_id: string;
  title: string;
  amount: number;
  currency: Currency;
  due_on: string | null;
  note: string;
};

// Alert, push and email, only when a Super Admin asks for it.
async function tellClients(letter: Letter) {
  const pushing = pushNews();
  const [origin, project, clients] = await Promise.all([
    bookingOrigin(),
    getWorkProject(letter.project_id),
    getProjectClients(letter.project_id),
  ]);
  if (project)
    await Promise.all(
      clients.map((client) =>
        mailClient(
          client.email,
          paymentEmail(
            {
              title: letter.title,
              amount: Number(letter.amount),
              currency: letter.currency,
              dueOn: letter.due_on,
              note: letter.note,
              project: project.id,
              projectName: project.name,
            },
            client.name,
            origin,
          ),
        ),
      ),
    );
  await pushing;
}

const refresh = (projectId: string) => {
  revalidatePath(`/tasks/projects/${projectId}`);
  revalidatePath("/portal/project/[projectId]", "layout");
};

export type PaymentInput = {
  title: string;
  amount: string;
  currency: Currency;
  dueOn: string;
  note: string;
  invoiceId: string | null;
};

export async function savePayment(
  projectId: string,
  id: string | null,
  input: PaymentInput,
): Promise<Result> {
  await requireRole(["owner"]);
  if (!isUuid(projectId) || (id !== null && !isUuid(id)))
    return fail("That project was not found.");
  const title = String(input.title ?? "").trim();
  const amount = readAmount(String(input.amount ?? ""));
  const day = String(input.dueOn ?? "");
  const invoice = input.invoiceId ?? null;
  if (amount === null) return fail("Write the amount, like 1,200.");
  if (!isCurrency(input.currency)) return fail("Pick dollars or rupees.");
  if (!title) return fail("Say what the payment is for.");
  if (day && !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return fail("Pick a date.");
  if (invoice !== null && !isUuid(invoice)) return fail(FAILED);

  const row = {
    title: title.slice(0, 160),
    amount,
    currency: input.currency,
    due_on: day || null,
    note: String(input.note ?? "")
      .trim()
      .slice(0, 1000),
    invoice_id: invoice,
  };
  const supabase = await createClient();
  const table = supabase.from("app_client_payments");
  const { data, error } = await (
    id
      ? table.update(row).eq("id", id).eq("project_id", projectId)
      : table.insert({ ...row, project_id: projectId })
  ).select(COLUMNS);
  if (error || !data.length)
    return fail(error?.code === "P0001" ? error.message : FAILED);
  // Changing one is quiet. "Remind again" is there for that.
  if (!id) after(() => tellClients(data[0] as Letter));
  refresh(projectId);
  return { ok: true };
}

export async function remindPayment(id: string): Promise<Result> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That payment was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_client_payment_remind", {
    target: id,
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The reminder was not sent. Try again.",
    );
  const { data } = await supabase
    .from("app_client_payments")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (data) {
    after(() => tellClients(data as Letter));
    refresh(String(data.project_id));
  }
  return { ok: true };
}

export async function markPaid(
  id: string,
  paid: boolean,
  proofId: string | null = null,
): Promise<Result> {
  await requireRole(["owner"]);
  if (!isUuid(id) || (proofId !== null && !isUuid(proofId)))
    return fail("That payment was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_payments")
    .update({
      paid_at: paid ? new Date().toISOString() : null,
      ...(proofId || !paid ? { proof_id: proofId } : null),
    })
    .eq("id", id)
    .select("project_id");
  if (error || !data.length)
    return fail(error?.code === "P0001" ? error.message : FAILED);
  refresh(String(data[0].project_id));
  return { ok: true };
}

export async function deletePayment(id: string): Promise<Result> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That payment was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_payments")
    .delete()
    .eq("id", id)
    .select("project_id");
  if (error || !data.length) return fail("It was not deleted. Try again.");
  refresh(String(data[0].project_id));
  return { ok: true };
}

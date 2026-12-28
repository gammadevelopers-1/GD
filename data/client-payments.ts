import "server-only";

import type { ClientPayment } from "@/lib/clients/payments";
import { createClient } from "@/lib/supabase/server";

// The database gives them to Super Admins and to the client of the project.
export async function getPayments(projectId: string): Promise<ClientPayment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_payments")
    .select(
      "id, title, amount, currency, due_on, note, invoice_id, proof_id, reminded_at, paid_at",
    )
    .eq("project_id", projectId)
    .order("due_on", { nullsFirst: false })
    .order("created_at");
  if (error) throw new Error("The payments could not be loaded.");
  return data.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    amount: Number(row.amount),
    currency: row.currency as ClientPayment["currency"],
    dueOn: row.due_on ? String(row.due_on) : null,
    note: String(row.note),
    invoiceId: row.invoice_id ? String(row.invoice_id) : null,
    proofId: row.proof_id ? String(row.proof_id) : null,
    remindedAt: String(row.reminded_at),
    paidAt: row.paid_at ? String(row.paid_at) : null,
  }));
}

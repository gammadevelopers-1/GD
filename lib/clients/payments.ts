import { formatMoney, type Currency } from "@/lib/company/money";
import { formatDate } from "@/lib/projects/format";

export type ClientPayment = {
  id: string;
  title: string;
  amount: number;
  currency: Currency;
  dueOn: string | null;
  note: string;
  // Shared files with the Invoices tag.
  invoiceId: string | null;
  proofId: string | null;
  remindedAt: string;
  paidAt: string | null;
};

export const paymentText = (
  payment: Pick<ClientPayment, "amount" | "currency" | "dueOn">,
) =>
  formatMoney(payment.amount, payment.currency) +
  (payment.dueOn ? `, due ${formatDate(payment.dueOn)}` : "");

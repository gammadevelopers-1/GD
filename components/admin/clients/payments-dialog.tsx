"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  BellRing,
  Check,
  FileText,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import {
  deletePayment,
  markPaid,
  remindPayment,
  savePayment,
  type PaymentInput,
} from "@/app/(admin)/tasks/payment-actions";
import {
  addClientFiles,
  startClientUpload,
} from "@/app/(portal)/portal/file-actions";
import { AmountInput } from "@/components/admin/company/amount-input";
import {
  pickCompanyFiles,
  sendAll,
} from "@/components/admin/company/send-files";
import {
  Choose,
  ConfirmDialog,
  DatePicker,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TONE_SOFT } from "@/lib/admin-ui";
import type { PickedFile } from "@/lib/chat/upload";
import { INVOICES } from "@/lib/clients/files";
import { paymentText, type ClientPayment } from "@/lib/clients/payments";
import { titleOf } from "@/lib/company/files";
import {
  CURRENCIES,
  CURRENCY_LABEL,
  typedAmount,
  type Currency,
} from "@/lib/company/money";
import { uploadProblem } from "@/lib/files/limit";
import { cn } from "@/lib/utils";
import { TEAM_ZONE } from "@/lib/clients/meeting";

const FAILED = "That did not work. Try again.";

const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: TEAM_ZONE,
});

// Saved with the project's shared files, under Invoices.
async function shareInvoice(projectId: string, file: PickedFile) {
  const [sent] = await sendAll(
    (item) => startClientUpload(projectId, item),
    [file],
    new Map(),
    () => {},
  );
  const saved = await addClientFiles(
    projectId,
    [{ ...sent, title: titleOf(sent.name) }],
    [INVOICES],
  );
  if (!saved.ok) throw new Error(`The upload failed. ${saved.error}`);
  return saved.data[0];
}

type Box =
  | { kind: "form"; payment: ClientPayment | null }
  | { kind: "paid" | "delete"; payment: ClientPayment };

export function PaymentsDialog({
  projectId,
  payments,
  clients,
  open,
  onClose,
}: {
  projectId: string;
  payments: ClientPayment[];
  clients: string[];
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [box, setBox] = useState<Box | null>(null);
  const waiting = payments.filter((payment) => !payment.paidAt);
  const paid = payments.filter((payment) => payment.paidAt);
  const showForm = box?.kind === "form" || (open && !payments.length);
  const done = () => {
    setBox(null);
    router.refresh();
  };

  return (
    <>
      <FormDialog
        open={open && !showForm}
        onClose={onClose}
        title="Payments"
        wide
      >
        <div className="grid gap-4">
          {[
            { label: "Waiting", list: waiting },
            { label: "Paid", list: paid },
          ].map(({ label, list }) =>
            list.length ? (
              <section key={label} aria-label={label}>
                <h3 className="text-muted-foreground mb-1 text-[13px] font-medium">
                  {label}
                </h3>
                <ul className="divide-y divide-black/[0.06]">
                  {list.map((payment) => (
                    <PaymentRow
                      key={payment.id}
                      payment={payment}
                      onBox={setBox}
                      onChanged={() => router.refresh()}
                    />
                  ))}
                </ul>
              </section>
            ) : null,
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            size="lg"
            onClick={() => setBox({ kind: "form", payment: null })}
          >
            <Plus data-icon="inline-start" />
            New reminder
          </Button>
        </DialogFooter>
      </FormDialog>

      <FormDialog
        open={open && showForm}
        onClose={() => (payments.length ? setBox(null) : onClose())}
        title={
          box?.kind === "form" && box.payment
            ? "Edit payment"
            : "Payment reminder"
        }
      >
        <PaymentForm
          projectId={projectId}
          payment={box?.kind === "form" ? box.payment : null}
          clients={clients}
          onCancel={() => (payments.length ? setBox(null) : onClose())}
          onDone={done}
        />
      </FormDialog>

      <FormDialog
        open={box?.kind === "paid"}
        onClose={() => setBox(null)}
        title="Mark as paid"
      >
        {box?.kind === "paid" ? (
          <PaidForm
            projectId={projectId}
            payment={box.payment}
            onCancel={() => setBox(null)}
            onDone={done}
          />
        ) : null}
      </FormDialog>
      <DeleteBox
        payment={box?.kind === "delete" ? box.payment : null}
        onClose={() => setBox(null)}
        onDone={done}
      />
    </>
  );
}

function PaymentRow({
  payment,
  onBox,
  onChanged,
}: {
  payment: ClientPayment;
  onBox: (box: Box) => void;
  onChanged: () => void;
}) {
  const [busy, start] = useTransition();
  const { paidAt } = payment;
  const file = payment.proofId ?? payment.invoiceId;

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: string,
  ) =>
    start(async () => {
      const result = await action().catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? FAILED);
        return;
      }
      toast.success(done);
      onChanged();
    });

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-medium">{payment.title}</p>
        <p className="text-muted-foreground truncate text-[13px] tabular-nums">
          {paymentText(payment)}
        </p>
      </div>
      <span
        className={cn(
          "rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums",
          TONE_SOFT[paidAt ? "ok" : "warning"],
        )}
      >
        {paidAt
          ? `Paid ${stamp.format(new Date(paidAt))}`
          : `Reminded ${stamp.format(new Date(payment.remindedAt))}`}
      </span>
      <div className="flex items-center gap-1.5">
        {file ? (
          <Button
            asChild
            variant="outline"
            size="icon"
            className="text-muted-foreground size-10 md:size-8"
          >
            <a
              href={`/api/client-files/${file}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open the ${payment.proofId ? "proof" : "invoice"} of ${payment.title}`}
            >
              <FileText />
            </a>
          </Button>
        ) : null}
        {paidAt ? null : (
          <Button
            type="button"
            variant="outline"
            className="h-10 md:h-8"
            onClick={() => onBox({ kind: "paid", payment })}
          >
            <Check />
            Paid
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={busy}
              aria-label={`Options for ${payment.title}`}
              className="text-muted-foreground size-10 md:size-8"
            >
              {busy ? <Spinner /> : <MoreHorizontal />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            {paidAt ? (
              <DropdownMenuItem
                onSelect={() =>
                  run(() => markPaid(payment.id, false), "Back to waiting")
                }
              >
                <Undo2 />
                Not paid yet
              </DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuItem
                  onSelect={() =>
                    run(() => remindPayment(payment.id), "Reminder sent")
                  }
                >
                  <BellRing />
                  Remind again
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => onBox({ kind: "form", payment })}
                >
                  <Pencil />
                  Edit
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onBox({ kind: "delete", payment })}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function FilePick({
  label,
  file,
  onFile,
}: {
  label: string;
  file: PickedFile | null;
  onFile: (file: PickedFile | null) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <input
        ref={picker}
        type="file"
        hidden
        aria-label={label}
        onChange={async (event) => {
          const chosen = [...(event.target.files ?? [])];
          event.target.value = "";
          const [picked] = await pickCompanyFiles(chosen);
          if (picked) onFile(picked);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="min-w-0 shrink"
        onClick={() => picker.current?.click()}
      >
        <Paperclip data-icon="inline-start" />
        <span className="truncate">{file ? file.file.name : label}</span>
      </Button>
      {file ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Take the file off"
          className="size-10 md:size-8"
          onClick={() => onFile(null)}
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}

function PaymentForm({
  projectId,
  payment,
  clients,
  onCancel,
  onDone,
}: {
  projectId: string;
  payment: ClientPayment | null;
  clients: string[];
  onCancel: () => void;
  onDone: () => void;
}) {
  const [values, setValues] = useState<PaymentInput>({
    title: payment?.title ?? "",
    amount: payment ? typedAmount(String(payment.amount)) : "",
    currency: payment?.currency ?? "USD",
    dueOn: payment?.dueOn ?? "",
    note: payment?.note ?? "",
    invoiceId: payment?.invoiceId ?? null,
  });
  const [file, setFile] = useState<PickedFile | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const set = (next: Partial<PaymentInput>) => {
    setProblem("");
    setValues((now) => ({ ...now, ...next }));
  };

  const save = () =>
    start(async () => {
      try {
        let { invoiceId } = values;
        if (file && values.title.trim() && values.amount) {
          invoiceId = await shareInvoice(projectId, file);
          // Trying again does not share it twice.
          setFile(null);
          setValues((now) => ({ ...now, invoiceId }));
        }
        const result = await savePayment(projectId, payment?.id ?? null, {
          ...values,
          invoiceId,
        });
        if (!result.ok) return setProblem(result.error);
        toast.success(
          payment ? "Saved" : `Reminder sent to ${clients.join(", ")}`,
        );
        onDone();
      } catch (error) {
        setProblem(file ? uploadProblem(error) : FAILED);
      }
    });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <FormField label="What is it for" htmlFor="payment-title">
        <Input
          id="payment-title"
          autoFocus
          autoComplete="off"
          maxLength={160}
          placeholder="Second half of the website"
          value={values.title}
          onChange={(event) => set({ title: event.target.value })}
          className="h-10 md:h-8"
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Amount" htmlFor="payment-amount">
          <AmountInput
            id="payment-amount"
            value={values.amount}
            onChange={(amount) => set({ amount })}
            className="h-10 tabular-nums md:h-8"
          />
        </FormField>
        <FormField label="Currency">
          <CurrencyPick
            value={values.currency}
            onChange={(currency) => set({ currency })}
          />
        </FormField>
        <FormField label="Due date (optional)">
          <DatePicker
            label="Due date"
            value={values.dueOn}
            onChange={(dueOn) => set({ dueOn })}
          />
        </FormField>
      </div>
      <FormField label="Note (optional)" htmlFor="payment-note">
        <Textarea
          id="payment-note"
          rows={2}
          maxLength={1000}
          placeholder="Bank details, or anything they need to pay"
          value={values.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </FormField>
      <FilePick
        label={values.invoiceId ? "Change the invoice" : "Add the invoice"}
        file={file}
        onFile={setFile}
      />
      {payment ? null : (
        <p className="text-muted-foreground text-[13px]">
          {clients.join(", ")} {clients.length === 1 ? "sees" : "see"} it on
          their dashboard and {clients.length === 1 ? "gets" : "get"} an email.
        </p>
      )}
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {payment ? "Save" : "Send reminder"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CurrencyPick({
  value,
  onChange,
}: {
  value: Currency;
  onChange: (currency: Currency) => void;
}) {
  return (
    <Choose
      label="Currency"
      value={value}
      onChange={(next) => onChange(next as Currency)}
      options={CURRENCIES.map((item) => ({
        value: item,
        label: CURRENCY_LABEL[item],
      }))}
    />
  );
}

function PaidForm({
  projectId,
  payment,
  onCancel,
  onDone,
}: {
  projectId: string;
  payment: ClientPayment;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  // Shared once, also when saving had to be tried again.
  const shared = useRef<string | null>(null);

  const save = () =>
    start(async () => {
      try {
        if (file && !shared.current)
          shared.current = await shareInvoice(projectId, file);
        const result = await markPaid(payment.id, true, shared.current);
        if (!result.ok) return setProblem(result.error);
        toast.success(`${payment.title} is paid`);
        onDone();
      } catch (error) {
        setProblem(uploadProblem(error));
      }
    });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <p className="text-sm">
        <span className="font-medium">{payment.title}</span>,{" "}
        {paymentText(payment)}. It leaves the client&apos;s dashboard.
      </p>
      <FilePick
        label="Add proof of payment"
        file={file}
        onFile={(next) => {
          shared.current = null;
          setFile(next);
        }}
      />
      <p className="text-muted-foreground text-[13px]">
        The proof is kept in the shared Resources, under {INVOICES}.
      </p>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Mark as paid
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteBox({
  payment,
  onClose,
  onDone,
}: {
  payment: ClientPayment | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, start] = useTransition();
  return (
    <ConfirmDialog
      open={payment !== null}
      onClose={onClose}
      question={`Delete ${payment?.title ?? "this payment"}?`}
      note="It leaves the client's dashboard too. Its files stay in Resources."
      confirm="Delete"
      pending={busy}
      onConfirm={() =>
        start(async () => {
          if (!payment) return;
          const result = await deletePayment(payment.id).catch(() => null);
          if (!result?.ok) {
            toast.error(result?.error ?? FAILED);
            return;
          }
          onDone();
        })
      }
    />
  );
}

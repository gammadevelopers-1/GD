import { jobTitleProblem, type TeamRole } from "@/lib/team/records";

export const EMPLOYEE_FIELDS = [
  "jobTitle",
  "phone",
  "cnic",
  "startDate",
  "salaryAmount",
  "leavesPerYear",
  "availableFrom",
  "bankAccountTitle",
  "bankName",
  "bankAccountNumber",
] as const;

export type EmployeeField = (typeof EMPLOYEE_FIELDS)[number];
export type EmployeeValues = Record<EmployeeField, string>;
export type EmployeeErrors = Partial<Record<EmployeeField, string>>;

export type EmployeeRecord = {
  jobTitle: string | null;
  phone: string | null;
  cnic: string | null;
  startDate: string | null;
  salaryAmount: number | null;
  leavesPerYear: number | null;
  // "10:00", Pakistan time.
  availableFrom: string | null;
  bankAccountTitle: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
};

export const FILE_KINDS = [
  "cnic_front",
  "cnic_back",
  "agreement",
  "evidence",
  "salary",
  "other",
] as const;
export type FileKind = (typeof FILE_KINDS)[number];

const PHONE = /^[+0-9][0-9\s\-()]{4,31}$/;
const SALARY_MAX = 99_999_999;

export function formatCnic(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 13) return null;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

function realDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function checkEmployee(
  role: TeamRole,
  raw: EmployeeValues,
): {
  errors: EmployeeErrors;
  record: EmployeeRecord;
} {
  const errors: EmployeeErrors = {};
  const text = Object.fromEntries(
    EMPLOYEE_FIELDS.map((name) => [name, String(raw[name] ?? "").trim()]),
  ) as EmployeeValues;

  const named = (name: EmployeeField) => {
    const value = text[name];
    if (value && (value.length < 2 || value.length > 120))
      errors[name] = "Use 2 to 120 letters.";
    return value || null;
  };
  const title = jobTitleProblem(role, text.jobTitle);
  if (title) errors.jobTitle = title;
  const bankName = named("bankName");
  const bankAccountTitle = named("bankAccountTitle");

  if (text.phone && !PHONE.test(text.phone))
    errors.phone = "That phone number is not right.";

  const cnic = text.cnic ? formatCnic(text.cnic) : null;
  if (text.cnic && !cnic) errors.cnic = "A CNIC has 13 digits.";

  if (text.startDate && !realDate(text.startDate))
    errors.startDate = "Choose a real date.";

  const salary = Number(text.salaryAmount.replace(/[\s,]/g, ""));
  if (text.salaryAmount && !(salary >= 0 && salary <= SALARY_MAX))
    errors.salaryAmount = "Type the salary as a number.";

  const leaves = Number(text.leavesPerYear);
  if (
    text.leavesPerYear &&
    !(Number.isInteger(leaves) && leaves >= 0 && leaves <= 365)
  )
    errors.leavesPerYear = "Use a number from 0 to 365.";

  if (
    text.availableFrom &&
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(text.availableFrom)
  )
    errors.availableFrom = "Choose a time.";

  const account = text.bankAccountNumber.replace(/[\s-]/g, "").toUpperCase();
  if (account && !/^[A-Z0-9]{6,34}$/.test(account))
    errors.bankAccountNumber = "Use the account number or IBAN.";

  return {
    errors,
    record: {
      jobTitle: text.jobTitle || null,
      phone: text.phone || null,
      cnic,
      startDate: text.startDate || null,
      salaryAmount: text.salaryAmount ? salary : null,
      leavesPerYear: text.leavesPerYear ? leaves : null,
      availableFrom: text.availableFrom || null,
      bankAccountTitle,
      bankName,
      bankAccountNumber: account || null,
    },
  };
}

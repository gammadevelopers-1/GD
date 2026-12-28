import type { TabAccess } from "@/lib/team/tabs";

// The roles that can be given. There is one Super Admin.
export const TEAM_ROLES = ["user", "developer", "sales", "admin"] as const;
export const ONE_OWNER = "There can only be one Super Admin.";
// Finance is an older role. It stays for people who already have it.
export type TeamRole = (typeof TEAM_ROLES)[number] | "finance" | "owner";
export type AccessRole = "owner" | "member" | "finance";
export type MemberType = "user" | "developer" | "sales" | "admin";

// An Admin is saved as an owner of the type admin.
export function toTeamRole(role: unknown, memberType: unknown): TeamRole {
  if (role === "owner") return memberType === "admin" ? "admin" : "owner";
  if (role === "finance") return role;
  return memberType === "developer" || memberType === "sales"
    ? memberType
    : "user";
}

export function fromTeamRole(role: TeamRole): {
  role: AccessRole;
  memberType: MemberType;
} {
  if (role === "admin") return { role: "owner", memberType: "admin" };
  return role === "owner" || role === "finance"
    ? { role, memberType: "user" }
    : { role: "member", memberType: role };
}

export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Super Admin",
  admin: "Admin",
  user: "User",
  developer: "Developer",
  sales: "Sales",
  finance: "Finance",
};

// Sees everything in the tabs they have.
export const runsThings = (role: TeamRole) =>
  role === "owner" || role === "admin";

export const TEAM_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "role",
  "jobTitle",
] as const;

export type TeamField = (typeof TEAM_FIELDS)[number];
export type TeamFieldErrors = Partial<Record<TeamField, string>>;
export type TeamFormValues = Record<TeamField, string>;

export type TeamFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: TeamFieldErrors;
  values: TeamFormValues | null;
};

export const IDLE_TEAM_FORM: TeamFormState = {
  status: "idle",
  message: null,
  fieldErrors: {},
  values: null,
};

export function teamFormError(
  message: string,
  fieldErrors: TeamFieldErrors = {},
  values: TeamFormValues | null = null,
): TeamFormState {
  return { status: "error", message, fieldErrors, values };
}

export function teamFormSuccess(message: string): TeamFormState {
  return { status: "success", message, fieldErrors: {}, values: null };
}

export type ParsedTeamRecord = {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  role: TeamRole;
  jobTitle: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;

export const JOB_TITLE_MAX = 120;

// Everyone has a job title, except the Super Admin.
export function jobTitleProblem(role: TeamRole, title: string) {
  if (!title) return role === "owner" ? null : "Enter their job title.";
  return title.length < 2 || title.length > JOB_TITLE_MAX
    ? `Use 2 to ${JOB_TITLE_MAX} letters.`
    : null;
}

export const isEmail = (value: string) => EMAIL.test(value);

export function isTeamRole(value: string): value is TeamRole {
  return (
    value === "finance" ||
    value === "owner" ||
    TEAM_ROLES.some((role) => role === value)
  );
}

export function teamForm(values: TeamFormValues, access: TabAccess) {
  const data = new FormData();
  for (const field of TEAM_FIELDS) data.set(field, values[field]);
  data.set("access", JSON.stringify(access));
  return data;
}

export function readTeamForm(formData: FormData): TeamFormValues {
  const values = {} as TeamFormValues;
  for (const field of TEAM_FIELDS) {
    values[field] = String(formData.get(field) ?? "").trim();
  }
  return values;
}

export function validateTeamRecord(values: TeamFormValues): {
  errors: TeamFieldErrors;
  parsed: ParsedTeamRecord | null;
} {
  const errors: TeamFieldErrors = {};
  const { firstName, lastName, role, jobTitle } = values;
  const email = values.email.toLowerCase();

  if (!firstName) errors.firstName = "Enter their first name.";
  else if (firstName.length > NAME_MAX)
    errors.firstName = `Keep it under ${NAME_MAX} letters.`;
  if (!lastName) errors.lastName = "Enter their last name.";
  else if (lastName.length > NAME_MAX)
    errors.lastName = `Keep it under ${NAME_MAX} letters.`;
  if (!email) errors.email = "Enter their email.";
  else if (!isEmail(email)) errors.email = "That email is not right.";
  if (!isTeamRole(role)) {
    errors.role = "Choose a role.";
    return { errors, parsed: null };
  }
  const title = jobTitleProblem(role, jobTitle);
  if (title) errors.jobTitle = title;

  if (Object.keys(errors).length) return { errors, parsed: null };
  return {
    errors,
    parsed: {
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`,
      email,
      role,
      jobTitle: jobTitle || null,
    },
  };
}

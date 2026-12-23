import type { TabAccess } from "@/lib/team/tabs";

export const TEAM_ROLES = ["user", "developer", "sales", "owner"] as const;
// Finance is an older role. It stays for people who already have it.
export type TeamRole = (typeof TEAM_ROLES)[number] | "finance";
export type AccessRole = "owner" | "member" | "finance";
export type MemberType = "user" | "developer" | "sales";

export function toTeamRole(role: unknown, memberType: unknown): TeamRole {
  if (role === "owner" || role === "finance") return role;
  return memberType === "developer" || memberType === "sales"
    ? memberType
    : "user";
}

export function fromTeamRole(role: TeamRole): {
  role: AccessRole;
  memberType: MemberType;
} {
  return role === "owner" || role === "finance"
    ? { role, memberType: "user" }
    : { role: "member", memberType: role };
}

export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Super Admin",
  user: "User",
  developer: "Developer",
  sales: "Sales",
  finance: "Finance",
};

export const TEAM_FIELDS = ["firstName", "lastName", "email", "role"] as const;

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
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const NAME_MAX = 60;
export const PASSWORD_MIN = 12;

export const isEmail = (value: string) => EMAIL.test(value);

export function isTeamRole(value: string): value is TeamRole {
  return value === "finance" || TEAM_ROLES.some((role) => role === value);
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
  const { firstName, lastName, role } = values;
  const email = values.email.toLowerCase();

  if (!firstName) errors.firstName = "Enter their first name.";
  else if (firstName.length > NAME_MAX)
    errors.firstName = `Keep it under ${NAME_MAX} letters.`;
  if (!lastName) errors.lastName = "Enter their last name.";
  else if (lastName.length > NAME_MAX)
    errors.lastName = `Keep it under ${NAME_MAX} letters.`;
  if (!email) errors.email = "Enter their email.";
  else if (!isEmail(email)) errors.email = "That email is not right.";
  if (!isTeamRole(role)) errors.role = "Choose a role.";

  if (Object.keys(errors).length || !isTeamRole(role))
    return { errors, parsed: null };
  const fullName = `${firstName} ${lastName}`;
  return { errors, parsed: { firstName, lastName, fullName, email, role } };
}

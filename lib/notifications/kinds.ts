export const NEEDED_KINDS = [
  "sales_meeting",
  "sales_meeting_soon",
  "sales_notes_due",
  "sales_step",
  "sales_follow_up",
  "task_chat",
] as const;

export type NotificationKind = (typeof NEEDED_KINDS)[number];

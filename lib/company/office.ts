export type Announcement = {
  id: string;
  body: string;
  createdAt: string;
  readBy: number;
};

export const ANNOUNCEMENT_MAX = 2000;

export type ConfidentialItem = {
  id: string;
  title: string;
  folder: string | null;
  updatedAt: string;
};

export const FOLDER_IDEAS = [
  "Bank",
  "Email",
  "Backup codes",
  "Tax",
  "Stripe",
  "Clients",
];

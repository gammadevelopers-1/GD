export type Reader = {
  id: string;
  name: string;
  photo: string | null;
  readAt: string;
};

export type Announcement = {
  id: string;
  body: string;
  createdAt: string;
  // First to read comes first. The writer is not counted.
  readers: Reader[];
  team: number;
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

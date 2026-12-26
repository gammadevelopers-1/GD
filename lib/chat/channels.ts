export type ChatChannel = {
  id: string;
  name: string;
  // Set for the chat a project has with its client.
  project: { id: string; logo: string | null; logoDark: string | null } | null;
  // Account ids. Empty for a client chat: that one follows the project.
  people: string[];
};

export type ChannelPerson = {
  id: string;
  name: string;
  photo: string | null;
  // Without the Team chat tab nobody can open a channel.
  hasChat: boolean;
};

export const CHANNEL_NAME_MAX = 60;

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
  superAdmin: boolean;
};

export type RemovedPerson = { id: string; name: string; photo: string | null };

// What the Super Admin needs to change who is in a chat.
export type ChatManage = {
  // A team channel has its own list, so nobody is kept on a removed list.
  ownList: boolean;
  superAdmins: string[];
  removed: RemovedPerson[];
};

export const CHANNEL_NAME_MAX = 60;

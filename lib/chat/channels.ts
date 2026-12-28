export type ChatChannel = {
  id: string;
  name: string;
  // Set for a chat with a client.
  project: {
    id: string;
    name: string;
    logo: string | null;
    logoDark: string | null;
  } | null;
  // False for the main client chat: that one follows the project.
  ownList: boolean;
  // Account ids of the picked team people. Empty for the main client chat.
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
  // A channel with its own list, so nobody of the team is kept on a removed list.
  ownList: boolean;
  superAdmins: string[];
  removed: RemovedPerson[];
};

export const CHANNEL_NAME_MAX = 60;

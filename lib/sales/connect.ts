export const GOOGLE_STATE_COOKIE = "gd_sales_google";

export const CONNECT_MESSAGES = {
  connected: "Google Calendar is connected.",
  refused: "Google Calendar was not connected.",
  expired: "That took too long. Press Connect again.",
  "no-key": "CREDENTIAL_ENCRYPTION_KEYS is not set on the server.",
  "no-google":
    "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set on the server.",
  failed: "Google did not finish the connection. Try again.",
} as const;

export type ConnectMessage = keyof typeof CONNECT_MESSAGES;

export function settingsUrl(origin: string, result: ConnectMessage) {
  return `${origin}/sales/settings?tab=calendar&google=${result}`;
}

export const SETTINGS_TABS = [
  "profiles",
  "campaigns",
  "calendar",
  "reminders",
  "access",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

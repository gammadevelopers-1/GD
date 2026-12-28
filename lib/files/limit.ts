// Keep this the same as the upload limit in the Supabase storage settings.
export const UPLOAD_MAX_MB =
  Number(process.env.NEXT_PUBLIC_UPLOAD_MAX_MB) > 0
    ? Number(process.env.NEXT_PUBLIC_UPLOAD_MAX_MB)
    : 50;
export const UPLOAD_MAX = UPLOAD_MAX_MB * 1024 * 1024;

export const UPLOAD_MAX_TEXT =
  UPLOAD_MAX_MB >= 1024
    ? `${Math.round((UPLOAD_MAX_MB / 1024) * 10) / 10} GB`
    : `${UPLOAD_MAX_MB} MB`;

export const TOO_BIG = `Files can be up to ${UPLOAD_MAX_TEXT}.`;

export const tooBigText = (names: string[]) =>
  `${names.join(", ")} ${names.length > 1 ? "are" : "is"} over ${UPLOAD_MAX_TEXT}.`;

// Messages written for people, from a failed upload.
export const uploadProblem = (error: unknown) =>
  error instanceof Error && /upload|Files can be|empty/.test(error.message)
    ? error.message
    : "The upload did not work. Try again.";

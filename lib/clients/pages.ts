export const clientPage = (projectId: string, place = "") =>
  `/portal/project/${projectId}${place}`;

// Where a client goes after signing in: the page they asked for, if it is one of theirs.
export const clientHome = (next?: string) =>
  next && /^\/portal\/(project\/)?[\w/-]+$/.test(next) ? next : "/portal";

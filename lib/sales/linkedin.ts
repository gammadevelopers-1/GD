export function cleanLinkedin(value: string | null | undefined) {
  const text = value?.trim();
  if (!text || text.length > 500) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^([a-z0-9-]+\.)?linkedin\.com$/i.test(url.hostname)) return null;

  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {}
  const parts = path.split("/").filter(Boolean);
  const kind = parts[0]?.toLowerCase();

  if (kind === "in" && parts[1])
    return `https://www.linkedin.com/in/${parts[1].replace(/[\s?#]/g, "")}`;
  if (kind === "sales" && /^(lead|people)$/i.test(parts[1] ?? "") && parts[2])
    return `https://www.linkedin.com/sales/lead/${parts[2].split(",")[0].replace(/[\s?#]/g, "")}`;
  return null;
}

export function cleanLink(value: string | null | undefined) {
  const text = value?.trim();
  if (!text || text.length > 1000) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".")
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function cleanLinkedinId(value: string | null | undefined) {
  const id = value?.trim() ?? "";
  return /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : "";
}

export function linkedinIdOf(url: string | null | undefined) {
  return url?.match(/\/(?:in|sales\/lead)\/(ACw[A-Za-z0-9_-]+)/)?.[1] ?? "";
}

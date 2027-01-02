import { site } from "@/lib/content/site";

// The look of our emails: a dark header with the logo, one white card and the
// address under it. Also drawn in the browser, as a preview.

const COLOR = {
  ground: "#f4f4ee",
  dark: "#16181c",
  darkHead: "#ecece4",
  darkDim: "#848a82",
  brand: "#2fe85c",
  ink: "#14171a",
  soft: "#4b5148",
  dim: "#696e66",
  line: "#e1e2da",
  green: "#0d7728",
} as const;

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const EYEBROW = `font:500 10.5px ${MONO};letter-spacing:1.8px;text-transform:uppercase`;

export type CardLink = { label: string; href: string };
export type CardRow = { label: string; value: string; href?: string };
export type CardWhen = {
  day: string;
  time: string;
  zone: string;
  struck?: string;
};

export const esc = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const escLines = (value: string) => esc(value).replace(/\r?\n/g, "<br>");

function logo(origin: string | null) {
  if (origin?.startsWith("https://"))
    return `<img src="${esc(origin)}/gd-logo-light.png" width="118" height="21" alt="GAMMA" style="display:block;border:0;width:118px;height:21px;color:${COLOR.darkHead};font:800 20px ${SANS};letter-spacing:1px">`;
  return `<span style="font:800 21px ${SANS};letter-spacing:1px;color:${COLOR.darkHead}"><span style="color:${COLOR.brand}">G</span>AMMA</span>`;
}

// Takes HTML, so the text in it is escaped before.
export const cardText = (html: string) =>
  `<p style="margin:14px 0 0;font:400 15.5px/1.65 ${SANS};color:${COLOR.soft}">${html}</p>`;

export const cardSender = (name: string, rest: string) =>
  `<p style="margin:28px 0 0;font:400 14px/1.6 ${SANS};color:${COLOR.dim}"><span style="font-weight:600;color:${COLOR.ink}">${esc(name)}</span>${rest ? `<br>${escLines(rest)}` : ""}</p>`;

export const cardLink = (link: CardLink) =>
  `<a href="${esc(link.href)}" style="color:${COLOR.green};text-decoration:underline">${esc(link.label)}</a>`;

export const cardWhen = (when: CardWhen) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;background:${COLOR.ground};border-radius:14px;border-left:4px solid ${COLOR.brand}"><tr><td style="padding:22px 24px">
${when.struck ? `<div style="font:400 14px/1.5 ${SANS};color:${COLOR.dim};text-decoration:line-through;margin:0 0 6px">${esc(when.struck)}</div>` : ""}
<div style="font:700 20px/1.3 ${SANS};letter-spacing:-.4px;color:${COLOR.ink}">${esc(when.day)}</div>
<div style="font:600 17px/1.4 ${SANS};color:${COLOR.green};margin-top:4px">${esc(when.time)}</div>
<div style="font:400 13px/1.5 ${SANS};color:${COLOR.dim};margin-top:4px">${esc(when.zone)}</div>
</td></tr></table>`;

export const cardRows = (rows: CardRow[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0">${rows
    .map(
      (row) =>
        `<tr><td style="padding:12px 0;border-top:1px solid ${COLOR.line}"><div style="${EYEBROW};color:${COLOR.dim}">${esc(row.label)}</div><div style="font:400 15px/1.55 ${SANS};color:${COLOR.ink};margin-top:5px;word-break:break-word">${
          row.href
            ? `<a href="${esc(row.href)}" style="color:${COLOR.green}">${escLines(row.value)}</a>`
            : escLines(row.value)
        }</div></td></tr>`,
    )
    .join("")}</table>`;

export const cardButton = (button: CardLink) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td style="background:${COLOR.brand};border-radius:999px"><a href="${esc(button.href)}" style="display:inline-block;padding:15px 28px;font:700 15px/1 ${SANS};color:${COLOR.ink};text-decoration:none">${esc(button.label)}</a></td></tr></table>`;

export const cardLinks = (links: CardLink[]) =>
  `<p style="margin:18px 0 0;font:500 14px/1.6 ${SANS}">${links.map(cardLink).join("&nbsp;&nbsp;&nbsp;")}</p>`;

export const cardQuiet = (quiet: CardLink & { text: string }) =>
  `<p style="margin:30px 0 0;padding-top:20px;border-top:1px solid ${COLOR.line};font:400 13px/1.6 ${SANS};color:${COLOR.darkDim}">${esc(quiet.text)} <a href="${esc(quiet.href)}" style="color:${COLOR.darkDim};text-decoration:underline">${esc(quiet.label)}</a></p>`;

export function emailCard(card: {
  origin: string | null;
  preheader: string;
  eyebrow: string;
  heading: string;
  // The parts under the heading, as HTML.
  inner: string;
}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(card.heading)}</title></head>
<body style="margin:0;padding:0;background:${COLOR.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(card.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.ground}"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">
<tr><td style="background:${COLOR.dark};border-radius:18px 18px 0 0;padding:24px 32px;border-bottom:3px solid ${COLOR.brand}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="left">${logo(card.origin)}</td><td align="right" style="${EYEBROW};color:${COLOR.darkDim}">${esc(card.eyebrow)}</td></tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${COLOR.line};border-top:0;border-radius:0 0 18px 18px;padding:34px 32px 32px">
<h1 style="margin:0;font:700 27px/1.18 ${SANS};letter-spacing:-.9px;color:${COLOR.ink}">${esc(card.heading)}</h1>
${card.inner}
</td></tr>
<tr><td style="padding:22px 32px 0;font:400 12px/1.6 ${SANS};color:${COLOR.darkDim}">${esc(site.name)}<br>${esc(site.address.line1)}, ${esc(site.address.line2)}</td></tr>
</table></td></tr></table></body></html>`;
}

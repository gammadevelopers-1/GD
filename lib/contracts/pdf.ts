import "server-only";

import path from "node:path";
import PDFDocument from "pdfkit";

import type { IdeaDoc, IdeaNode } from "@/lib/projects/idea-doc";

export type ContractPdf = {
  title: string;
  label: string;
  project: string;
  doc: IdeaDoc;
  approval: {
    name: string;
    email: string;
    at: string;
    hash: string;
  } | null;
  // Adds the place to sign, with the hidden tags BoldSign turns into fields.
  toSign: boolean;
};

const FONTS = path.join(process.cwd(), "assets", "pdf-fonts");
const FONT_FILES = {
  regular: "LiberationSans-Regular.ttf",
  bold: "LiberationSans-Bold.ttf",
  italic: "LiberationSans-Italic.ttf",
  bolditalic: "LiberationSans-BoldItalic.ttf",
};
type Font = keyof typeof FONT_FILES;

const INK = "#14171a";
const SOFT = "#4b5148";
const LINE = "#d9dcd3";
const SIZE = 10.5;
const LEADING = 1.45;
const EDGE = 62;
const FOOT = 64;

export const SIGN_TAG = "sign_here";
export const DATE_TAG = "sign_date";
export const SIGN_SIZE = { width: 220, height: 48 };
export const DATE_SIZE = { width: 130, height: 24 };

// Signs the font does not have. Two open brackets would be read as a BoldSign tag.
const spelled = (text: string) =>
  text
    .replace(/\{\{/g, "{ {")
    .replace(/[\u2611\u2713\u2714]/g, "[x]")
    .replace(/\u2610/g, "[ ]")
    .replace(/\u20b9/g, "INR ")
    .replace(/\t/g, "    ");

type Piece = {
  text: string;
  font: Font;
  size: number;
  color: string;
  fill: string | null;
  underline: boolean;
  strike: boolean;
  link: string | null;
  rise: number;
  width: number;
};

type Align = "left" | "center" | "right" | "justify";

export async function contractPdf(input: ContractPdf): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: "A4",
    margins: { top: EDGE, bottom: FOOT, left: EDGE, right: EDGE },
    bufferPages: true,
    font: path.join(FONTS, FONT_FILES.regular),
    info: {
      Title: `${input.title}, ${input.label}`,
      Author: "Gamma Developers",
      ...(input.approval
        ? { CreationDate: new Date(input.approval.at) }
        : null),
    },
  });
  for (const [name, file] of Object.entries(FONT_FILES))
    pdf.registerFont(name, path.join(FONTS, file));

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });

  const right = pdf.page.width - EDGE;
  const bottom = pdf.page.height - FOOT;
  let y = EDGE;

  const measure = (text: string, font: Font, size: number) =>
    pdf.font(font).fontSize(size).widthOfString(text);

  function room(height: number) {
    if (y + height <= bottom) return;
    pdf.addPage();
    y = EDGE;
  }

  function piecesOf(
    nodes: IdeaNode[],
    base: { size: number; bold: boolean; color: string },
  ): (Piece | "break")[] {
    return nodes.flatMap((node): (Piece | "break")[] => {
      if (node.type === "hardBreak") return ["break"];
      if (node.type !== "text")
        return node.content ? piecesOf(node.content, base) : [];
      const marks = node.marks ?? [];
      const has = (type: string) => marks.some((mark) => mark.type === type);
      const attr = (type: string, key: string) => {
        const value = marks.find((mark) => mark.type === type)?.attrs?.[key];
        return typeof value === "string" ? value : null;
      };
      const bold = base.bold || has("bold");
      const font = `${bold ? "bold" : ""}${has("italic") ? "italic" : ""}`;
      const small = has("subscript") || has("superscript");
      const size = small ? base.size * 0.7 : base.size;
      const link = attr("link", "href");
      return spelled(node.text ?? "")
        .split(/(\s+)/)
        .filter(Boolean)
        .map((text) => ({
          text: /^\s+$/.test(text) ? " " : text,
          font: (font || "regular") as Font,
          size,
          color: link ? "#08743d" : (attr("textStyle", "color") ?? base.color),
          fill: attr("highlight", "color"),
          underline: has("underline") || Boolean(link),
          strike: has("strike"),
          link,
          rise: has("superscript")
            ? -base.size * 0.12
            : has("subscript")
              ? base.size * 0.42
              : 0,
          width: 0,
        }));
    });
  }

  // Breaks a word that is wider than the line, like a long address.
  function fit(piece: Piece, width: number): Piece[] {
    piece.width = measure(piece.text, piece.font, piece.size);
    if (piece.width <= width) return [piece];
    const out: Piece[] = [];
    let part = "";
    for (const letter of piece.text) {
      if (part && measure(part + letter, piece.font, piece.size) > width) {
        out.push({
          ...piece,
          text: part,
          width: measure(part, piece.font, piece.size),
        });
        part = "";
      }
      part += letter;
    }
    out.push({
      ...piece,
      text: part,
      width: measure(part, piece.font, piece.size),
    });
    return out;
  }

  function write(
    pieces: (Piece | "break")[],
    { left, size, align }: { left: number; size: number; align: Align },
  ) {
    const width = right - left;
    const lines: { pieces: Piece[]; last: boolean }[] = [];
    let line: Piece[] = [];
    let used = 0;
    const end = (last: boolean) => {
      while (line.at(-1)?.text === " ") line.pop();
      lines.push({ pieces: line, last });
      line = [];
      used = 0;
    };
    // Letters with different marks and no space between them stay together.
    const words: (Piece[] | "break")[] = [];
    for (const piece of pieces) {
      const last = words.at(-1);
      if (piece === "break") words.push("break");
      else if (
        piece.text !== " " &&
        Array.isArray(last) &&
        last.at(-1)?.text !== " "
      )
        last.push(piece);
      else words.push([piece]);
    }
    for (const word of words) {
      if (word === "break") {
        end(true);
        continue;
      }
      if (word[0].text === " " && !line.length) continue;
      const fitted = word.flatMap((piece) => fit(piece, width));
      const total = fitted.reduce((sum, piece) => sum + piece.width, 0);
      if (used + total > width && line.length && word[0].text !== " ")
        end(false);
      for (const piece of fitted) {
        if (used + piece.width > width && line.length && piece.text !== " ")
          end(false);
        line.push(piece);
        used += piece.width;
      }
    }
    end(true);

    const step = size * LEADING;
    for (const { pieces: row, last } of lines) {
      room(step);
      const total = row.reduce((sum, piece) => sum + piece.width, 0);
      const free = width - total;
      const gaps = row.filter((piece) => piece.text === " ").length;
      const stretch = align === "justify" && !last && gaps ? free / gaps : 0;
      let x =
        left + (align === "center" ? free / 2 : align === "right" ? free : 0);
      for (const piece of row) {
        const wide = piece.width + (piece.text === " " ? stretch : 0);
        if (piece.fill) pdf.rect(x, y - 1, wide, step - 1).fill(piece.fill);
        pdf
          .font(piece.font)
          .fontSize(piece.size)
          .fillColor(piece.color)
          .text(piece.text, x, y + piece.rise, {
            lineBreak: false,
            underline: piece.underline,
            strike: piece.strike,
            link: piece.link ?? undefined,
          });
        x += wide;
      }
      y += step;
    }
  }

  const plain = (
    text: string,
    options: {
      size?: number;
      bold?: boolean;
      color?: string;
      left?: number;
    } = {},
  ) => {
    const { size = SIZE, bold = false, color = INK, left = EDGE } = options;
    write(piecesOf([{ type: "text", text }], { size, bold, color }), {
      left,
      size,
      align: "left",
    });
  };

  const rule = () => {
    room(16);
    pdf
      .moveTo(EDGE, y + 6)
      .lineTo(right, y + 6)
      .lineWidth(0.7)
      .strokeColor(LINE)
      .stroke();
    y += 16;
  };

  function block(node: IdeaNode, left: number, tight: boolean) {
    const align = (
      ["center", "right", "justify"].includes(String(node.attrs?.textAlign))
        ? node.attrs?.textAlign
        : "left"
    ) as Align;

    if (node.type === "heading") {
      const level = Number(node.attrs?.level ?? 2);
      const size = level <= 2 ? 14.5 : level === 3 ? 12.5 : 11;
      y += y > EDGE ? size * 0.6 : 0;
      // A heading is not left alone at the end of a page.
      room(size * LEADING + SIZE * LEADING * 2);
      write(piecesOf(node.content ?? [], { size, bold: true, color: INK }), {
        left,
        size,
        align,
      });
      y += 4;
      return;
    }
    if (node.type === "horizontalRule") return rule();
    if (
      node.type === "bulletList" ||
      node.type === "orderedList" ||
      node.type === "taskList"
    ) {
      const start = Number(node.attrs?.start ?? 1) || 1;
      (node.content ?? []).forEach((item, index) => {
        const mark =
          node.type === "orderedList"
            ? `${start + index}.`
            : node.type === "taskList"
              ? item.attrs?.checked
                ? "[x]"
                : "[ ]"
              : "•";
        room(SIZE * LEADING);
        pdf
          .font("regular")
          .fontSize(SIZE)
          .fillColor(INK)
          .text(mark, left + 4, y, { lineBreak: false });
        const inside = left + (node.type === "bulletList" ? 18 : 26);
        (item.content ?? []).forEach((child) => block(child, inside, true));
        if (!item.content?.length) y += SIZE * LEADING;
      });
      y += tight ? 0 : 6;
      return;
    }
    if (node.type === "blockquote") {
      const [top, page] = [y, pdf.bufferedPageRange().count];
      (node.content ?? []).forEach((child) => block(child, left + 14, false));
      if (pdf.bufferedPageRange().count === page)
        pdf
          .moveTo(left + 4, top)
          .lineTo(left + 4, y - 6)
          .lineWidth(1.5)
          .strokeColor(LINE)
          .stroke();
      return;
    }
    if (node.type === "codeBlock") {
      const text = (node.content ?? []).map((item) => item.text ?? "").join("");
      for (const part of text.split("\n"))
        if (part.trim()) plain(part, { left, size: 9.5, color: SOFT });
        else y += SIZE;
      y += 6;
      return;
    }
    const pieces = piecesOf(node.content ?? [], {
      size: SIZE,
      bold: false,
      color: INK,
    });
    if (!pieces.length) {
      y += SIZE * LEADING * 0.6;
      return;
    }
    write(pieces, { left, size: SIZE, align });
    y += tight ? 2 : 7;
  }

  plain(input.title, { size: 20, bold: true });
  y += 2;
  plain(`${input.project}, ${input.label}`, { size: 10, color: SOFT });
  rule();
  y += 6;
  input.doc.content.forEach((node) => block(node, EDGE, false));

  if (input.approval) {
    const { name, email, at, hash } = input.approval;
    const when = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(at));
    y += 14;
    room(input.toSign ? 230 : 96);
    rule();
    y += 4;
    plain("Approved", { size: 12.5, bold: true });
    y += 4;
    plain(
      `${name} (${email}) approved ${input.label} on ${when} UTC from their own account.`,
    );
    y += 3;
    plain(`Text fingerprint (SHA-256): ${hash}`, { size: 8, color: SOFT });

    if (input.toSign) {
      y += 14;
      plain("Signature", { size: 12.5, bold: true });
      y += 8;
      const tags = [
        [SIGN_TAG, EDGE, SIGN_SIZE, name],
        [DATE_TAG, EDGE + SIGN_SIZE.width + 40, DATE_SIZE, "Date"],
      ] as const;
      const line = y + SIGN_SIZE.height;
      for (const [tag, x, size, below] of tags) {
        pdf
          .font("regular")
          .fontSize(8)
          .fillColor("#ffffff")
          .text(`{{@${tag}}}`, x, line - size.height, { lineBreak: false });
        pdf
          .moveTo(x, line + 4)
          .lineTo(x + size.width, line + 4)
          .lineWidth(0.7)
          .strokeColor(SOFT)
          .stroke();
        pdf
          .fontSize(9)
          .fillColor(SOFT)
          .text(spelled(below), x, line + 9, { lineBreak: false });
      }
      y = line + 24;
    }
  }

  const { count } = pdf.bufferedPageRange();
  for (let page = 0; page < count; page += 1) {
    pdf.switchToPage(page);
    pdf.page.margins.bottom = 0;
    const foot = pdf.page.height - 40;
    const number = `Page ${page + 1} of ${count}`;
    pdf.font("regular").fontSize(8).fillColor(SOFT);
    pdf.text(`${input.title.slice(0, 80)}, ${input.label}`, EDGE, foot, {
      lineBreak: false,
    });
    pdf.text(number, right - pdf.widthOfString(number), foot, {
      lineBreak: false,
    });
  }
  pdf.end();
  return done;
}

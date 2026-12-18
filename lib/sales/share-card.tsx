import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

const FONTS = join(process.cwd(), "app/fonts/HikasamiSans-1.0.0/ttf");
const bold = readFile(join(FONTS, "Hikasami-Bold.ttf"));
const medium = readFile(join(FONTS, "Hikasami-Medium.ttf"));
const logo = readFile(join(process.cwd(), "public/gd-logo-light.png")).then(
  (file) => `data:image/png;base64,${file.toString("base64")}`,
);

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export type CardChip = { strong?: string; text: string };

const KIND_LOOK = {
  person: {
    glow: "radial-gradient(70% 90% at 0% 0%, rgba(47,232,92,0.22) 0%, rgba(47,232,92,0.04) 45%, transparent 70%)",
    label: "#6ee7b7",
    bar: "#2fe85c",
  },
  meeting: {
    glow: "radial-gradient(70% 90% at 0% 0%, rgba(37,99,235,0.5) 0%, rgba(37,99,235,0.1) 45%, transparent 70%)",
    label: "#93c5fd",
    bar: "#2563eb",
  },
} as const;

const chipStyle = {
  display: "flex",
  alignItems: "center",
  padding: "14px 24px",
  borderRadius: 999,
  border: "2px solid rgba(236,236,228,0.16)",
  background: "rgba(236,236,228,0.06)",
  color: "#ecece4",
  fontSize: 30,
} as const;

export async function shareCard({
  kind,
  eyebrow,
  title,
  role,
  chips,
}: {
  kind: keyof typeof KIND_LOOK;
  eyebrow: string;
  title: string;
  role: string | null;
  chips: CardChip[];
}) {
  const look = KIND_LOOK[kind];
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px 0",
        background: "#15181b",
        backgroundImage: look.glow,
        fontFamily: "Hikasami",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={await logo} width={196} height={35} alt="" />
          <div
            style={{
              display: "flex",
              color: look.label,
              fontSize: 24,
              fontWeight: 500,
              letterSpacing: 4,
            }}
          >
            {eyebrow.toUpperCase()}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 58,
            color: "#ecece4",
            fontSize: 78,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: -3,
          }}
        >
          {clip(title, 46)}
        </div>
        {role ? (
          <div
            style={{
              display: "flex",
              marginTop: 20,
              color: "#c5c8bd",
              fontSize: 36,
              fontWeight: 500,
              lineHeight: 1.3,
            }}
          >
            {clip(role, 64)}
          </div>
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          {chips.map((chip, index) => (
            <div key={index} style={chipStyle}>
              {chip.strong ? (
                <span style={{ fontWeight: 700, marginRight: 12 }}>
                  {chip.strong}
                </span>
              ) : null}
              <span>{clip(chip.text, 40)}</span>
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 56,
            height: 10,
            background: look.bar,
            borderRadius: "10px 10px 0 0",
          }}
        />
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Hikasami", data: await medium, weight: 500, style: "normal" },
        { name: "Hikasami", data: await bold, weight: 700, style: "normal" },
      ],
      headers: {
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}

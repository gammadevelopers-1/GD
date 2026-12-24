"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ImagePlus, Moon, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { useCanChange } from "@/components/admin/can-change";

import {
  setProjectLogo,
  startProjectLogoUpload,
} from "@/app/(admin)/tasks/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { putFile } from "@/lib/chat/upload";
import { cn } from "@/lib/utils";

type Size = "xs" | "sm" | "md" | "lg";

const BOX: Record<Size, string> = {
  xs: "size-4 rounded-[4px] text-[9px]",
  sm: "size-5 rounded-md text-[10px]",
  md: "size-9 rounded-lg text-sm",
  lg: "size-12 rounded-xl text-lg",
};

// A project with no logo shows its first letter on a soft colour of its own.
const TINTS = [
  "bg-[oklch(0.93_0.04_255)] text-[oklch(0.42_0.12_255)]",
  "bg-[oklch(0.93_0.05_150)] text-[oklch(0.42_0.1_150)]",
  "bg-[oklch(0.94_0.05_85)] text-[oklch(0.45_0.1_70)]",
  "bg-[oklch(0.93_0.04_20)] text-[oklch(0.45_0.13_25)]",
  "bg-[oklch(0.93_0.04_300)] text-[oklch(0.43_0.12_300)]",
  "bg-[oklch(0.93_0.03_200)] text-[oklch(0.42_0.08_210)]",
];

function tintOf(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
}

export function ProjectLogo({
  name,
  logo,
  logoDark,
  size = "sm",
  className,
}: {
  name: string;
  logo?: string | null;
  // Shown in dark mode instead of logo.
  logoDark?: string | null;
  size?: Size;
  className?: string;
}) {
  const [broken, setBroken] = useState<string[]>([]);
  const light = logo && !broken.includes(logo) ? logo : null;
  const dark = logoDark && !broken.includes(logoDark) ? logoDark : null;
  const lightShown = light ?? dark;
  const lost = (src: string) => setBroken((list) => [...list, src]);

  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden font-semibold select-none",
        BOX[size],
        lightShown ? "bg-white ring-1 ring-black/[0.06]" : tintOf(name),
        className,
      )}
    >
      {lightShown ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightShown}
            alt=""
            draggable={false}
            onError={() => lost(lightShown)}
            className={cn(
              "col-start-1 row-start-1 size-full object-contain",
              dark && "dark:hidden",
            )}
          />
          {dark ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={dark}
              alt=""
              draggable={false}
              onError={() => lost(dark)}
              className="col-start-1 row-start-1 hidden size-full object-contain dark:block"
            />
          ) : null}
        </>
      ) : (
        (name.trim()[0] ?? "?").toUpperCase()
      )}
    </span>
  );
}

// Shrinks any picture to fit 256 x 256 (kept transparent), as WebP.
async function shrink(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That picture could not be read."));
      img.src = url;
    });
    const side = 256;
    const width = image.naturalWidth || side;
    const height = image.naturalHeight || side;
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("That picture could not be read.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.92),
    );
    if (!blob) throw new Error("That picture could not be read.");
    return new File([blob], "logo.webp", { type: blob.type || "image/webp" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The logo as a button: no logo opens the file picker straight away; with a
// logo it offers Change and Remove.
export function ProjectLogoPicker({
  projectId,
  name,
  logo: savedLogo,
  logoDark: savedDark,
  size = "md",
  className,
}: {
  projectId: string;
  name: string;
  logo: string | null;
  logoDark?: string | null;
  size?: Size;
  className?: string;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const saved = { logo: savedLogo, logoDark: savedDark ?? null };
  const [logos, setLogos] = useState(saved);
  const [seen, setSeen] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<"light" | "dark">("light");
  const [picker, setPicker] = useState<HTMLInputElement | null>(null);
  const { logo, logoDark } = logos;

  if (seen.logo !== saved.logo || seen.logoDark !== saved.logoDark) {
    setSeen(saved);
    setLogos(saved);
  }

  function choose(which: "light" | "dark") {
    setTarget(which);
    picker?.click();
  }

  async function upload(source: File, which: "light" | "dark") {
    if (!source.type.startsWith("image/")) {
      toast.error("Pick a picture: PNG, JPG, WebP or SVG.");
      return;
    }
    setBusy(true);
    try {
      const file = await shrink(source);
      const start = await startProjectLogoUpload(projectId, {
        type: file.type,
        size: file.size,
      });
      if (!start.ok) throw new Error(start.error);
      await putFile(start.data.url, file, () => {});
      const result = await setProjectLogo(projectId, start.data.path, which);
      if (!result.ok) throw new Error(result.error);
      setLogos(result.data);
      toast.success(
        which === "dark"
          ? `Dark mode logo for ${name} saved`
          : `Logo for ${name} saved`,
      );
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The logo did not upload. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(which: "dark" | "both") {
    setBusy(true);
    const result = await setProjectLogo(projectId, null, which).catch(
      () => null,
    );
    setBusy(false);
    if (!result?.ok) {
      toast.error(result?.error ?? "The logo was not removed. Try again.");
      return;
    }
    setLogos(result.data);
    router.refresh();
  }

  const face = (
    <span className="relative grid">
      <ProjectLogo name={name} logo={logo} logoDark={logoDark} size={size} />
      <span
        className={cn(
          "absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity",
          BOX[size],
          busy
            ? "opacity-100"
            : "opacity-0 group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100",
        )}
      >
        {busy ? (
          <Spinner className="size-4" />
        ) : (
          <ImagePlus className={size === "lg" ? "size-5" : "size-4"} />
        )}
      </span>
    </span>
  );

  const any = Boolean(logo || logoDark);

  // View-only people see the logo, nothing to click.
  if (!canChange)
    return (
      <ProjectLogo
        name={name}
        logo={logo}
        logoDark={logoDark}
        size={size}
        className={className}
      />
    );
  const label = any ? `Change the logo for ${name}` : `Add a logo for ${name}`;

  return (
    <>
      <input
        ref={setPicker}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
        hidden
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) void upload(chosen, target);
        }}
      />
      {any ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={label}
              title={label}
              disabled={busy}
              className={cn(
                "group/logo shrink-0 outline-none",
                BOX[size],
                className,
              )}
            >
              {face}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuItem onSelect={() => choose("light")}>
              <Upload />
              {logo ? "Change logo" : "Upload logo"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => choose("dark")}>
              <Moon />
              {logoDark ? "Change dark mode logo" : "Upload dark mode logo"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {logoDark && logo ? (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => void remove("dark")}
              >
                <Trash2 />
                Remove dark mode logo
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => void remove("both")}
            >
              <Trash2 />
              {logoDark && logo ? "Remove both logos" : "Remove logo"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={busy}
          onClick={() => choose("light")}
          className={cn(
            "group/logo shrink-0 outline-none",
            BOX[size],
            className,
          )}
        >
          {face}
        </button>
      )}
    </>
  );
}

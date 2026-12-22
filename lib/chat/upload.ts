import { fileKind } from "@/lib/chat/messages";

export type PickedFile = {
  key: string;
  file: File;
  url: string;
  width: number | null;
  height: number | null;
  duration?: number;
  wave?: number[];
};

const SIDE_MAX = 2000;
const SHRINK_FROM = 800 * 1024;

async function readImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const scale = Math.min(1, SIDE_MAX / Math.max(width, height));
  if (file.type !== "image/jpeg" || file.size < SHRINK_FROM) {
    bitmap.close();
    return { file, width, height };
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob || blob.size >= file.size) return { file, width, height };
  return {
    file: new File([blob], file.name, { type: "image/jpeg" }),
    width: canvas.width,
    height: canvas.height,
  };
}

function readVideo(url: string) {
  return new Promise<{ width: number | null; height: number | null }>(
    (resolve) => {
      const video = document.createElement("video");
      const done = () =>
        resolve({
          width: video.videoWidth || null,
          height: video.videoHeight || null,
        });
      video.preload = "metadata";
      video.muted = true;
      video.onloadedmetadata = done;
      video.onerror = done;
      window.setTimeout(done, 3000);
      video.src = url;
    },
  );
}

export async function pickFile(source: File): Promise<PickedFile> {
  const kind = fileKind(source);
  let file = source;
  let size: { width: number | null; height: number | null } = {
    width: null,
    height: null,
  };
  if (kind === "image") {
    const read = await readImage(source).catch(() => null);
    if (read) {
      file = read.file;
      size = { width: read.width, height: read.height };
    }
  }
  const url = URL.createObjectURL(file);
  if (kind === "video") size = await readVideo(url);
  return { key: crypto.randomUUID(), file, url, ...size };
}

export function putFile(
  url: string,
  file: File,
  onProgress: (sent: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream",
    );
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () =>
      request.status < 300
        ? resolve()
        : reject(new Error(`${file.name} did not upload. Try again.`));
    request.onerror = () =>
      reject(new Error(`${file.name} did not upload. Check your internet.`));
    request.send(file);
  });
}

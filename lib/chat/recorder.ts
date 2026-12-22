import type { PickedFile } from "@/lib/chat/upload";

const BARS = 40;
const TICK_MS = 80;
export const VOICE_MAX = 10 * 60;

const TYPES = [
  "audio/mp4;codecs=mp4a.40.2",
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];
const ENDINGS: Record<string, string> = {
  "audio/mp4": "m4a",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
};

export type Recording = {
  pause: () => void;
  resume: () => void;
  finish: () => Promise<PickedFile | null>;
  cancel: () => void;
};

function toBars(levels: number[]) {
  const top = Math.max(...levels, 0.01);
  const count = Math.min(BARS, Math.max(12, levels.length));
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * levels.length) / count);
    const to = Math.max(
      from + 1,
      Math.floor(((index + 1) * levels.length) / count),
    );
    const loudest = Math.max(...levels.slice(from, to), 0);
    return Math.round((loudest / top) * 100);
  });
}

export async function startRecording(
  onTick: (seconds: number, levels: number[]) => void,
): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    throw new Error("This browser cannot record.");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, {
    mimeType,
    audioBitsPerSecond: 48_000,
  });
  const context = new AudioContext();
  const meter = context.createAnalyser();
  meter.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(meter);
  void context.resume();

  const chunks: Blob[] = [];
  const levels: number[] = [];
  const samples = new Float32Array(meter.fftSize);
  let length = 0;
  let since = performance.now();
  const seconds = () =>
    (length +
      (recorder.state === "recording" ? performance.now() - since : 0)) /
    1000;

  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const timer = window.setInterval(() => {
    if (recorder.state !== "recording") return;
    meter.getFloatTimeDomainData(samples);
    const power = samples.reduce((sum, value) => sum + value * value, 0);
    levels.push(Math.sqrt(power / samples.length));
    onTick(seconds(), levels.slice(-60));
  }, TICK_MS);
  recorder.start(1000);
  since = performance.now();

  const release = () => {
    window.clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    void context.close().catch(() => null);
  };

  return {
    pause: () => {
      if (recorder.state !== "recording") return;
      length += performance.now() - since;
      recorder.pause();
    },
    resume: () => {
      if (recorder.state !== "paused") return;
      since = performance.now();
      recorder.resume();
    },
    cancel: () => {
      recorder.ondataavailable = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    },
    finish: async () => {
      const duration = seconds();
      if (recorder.state !== "inactive")
        await new Promise((resolve) => {
          recorder.onstop = resolve;
          recorder.stop();
        });
      release();
      if (duration < 0.7 || !chunks.length) return null;
      const type = (recorder.mimeType || mimeType || "audio/webm").split(
        ";",
      )[0];
      const file = new File(
        chunks,
        `Voice message.${ENDINGS[type] ?? "webm"}`,
        { type },
      );
      return {
        key: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
        width: null,
        height: null,
        duration: Math.round(duration * 10) / 10,
        wave: toBars(levels),
      };
    },
  };
}

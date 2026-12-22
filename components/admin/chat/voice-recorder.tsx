"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Pause, SendHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { clock } from "@/lib/chat/messages";
import { startRecording, VOICE_MAX, type Recording } from "@/lib/chat/recorder";
import type { PickedFile } from "@/lib/chat/upload";
import { cn } from "@/lib/utils";

const warn = (text: string) => toast.error(text, { position: "top-center" });

function problem(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError")
    return "Allow the microphone for this site, then try again.";
  if (name === "NotFoundError") return "No microphone was found.";
  if (name === "NotReadableError")
    return "The microphone is in use by another app.";
  return "The recording could not start. Try again.";
}

export function VoiceRecorder({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (voice: PickedFile) => void;
}) {
  const recording = useRef<Recording | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const finishing = useRef(false);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let live = true;
    startRecording((time, heard) => {
      setSeconds(time);
      setLevels(heard);
    })
      .then((started) => {
        if (!live) return started.cancel();
        recording.current = started;
        setReady(true);
      })
      .catch((error) => {
        if (!live) return;
        warn(problem(error));
        close.current();
      });
    return () => {
      live = false;
      if (!finishing.current) recording.current?.cancel();
    };
  }, []);

  async function finish() {
    if (finishing.current || !recording.current) return;
    finishing.current = true;
    const voice = await recording.current.finish();
    if (voice) return onDone(voice);
    warn("That was too short.");
    onClose();
  }

  const full = seconds >= VOICE_MAX;
  useEffect(() => {
    if (!full) return;
    recording.current?.pause();
  }, [full]);

  const top = Math.max(...levels, 0.05);

  return (
    <div
      role="group"
      aria-label="Voice recorder"
      className="flex h-10 items-center gap-1 sm:gap-1.5"
    >
      <Button
        type="button"
        variant="ghost"
        aria-label="Delete recording"
        className="size-10 shrink-0 px-0 text-red-600 hover:text-red-700"
        onClick={onClose}
      >
        <Trash2 className="size-4" />
      </Button>
      <div className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-white px-3">
        <span
          className={cn(
            "size-2 shrink-0 rounded-full bg-red-500",
            ready && !paused && !full && "animate-pulse",
          )}
        />
        <span
          role="timer"
          className="w-9 shrink-0 text-sm font-medium tabular-nums"
        >
          {clock(Math.floor(seconds))}
        </span>
        <span
          aria-hidden
          className="flex h-6 min-w-0 flex-1 items-center justify-end gap-0.5 overflow-hidden"
        >
          {levels.map((level, index) => (
            <span
              key={index}
              className="bg-gd-green-edge w-0.5 shrink-0 rounded-full"
              style={{ height: `${Math.max(10, (level / top) * 100)}%` }}
            />
          ))}
        </span>
      </div>
      {full ? null : (
        <Button
          type="button"
          variant="ghost"
          aria-label={paused ? "Keep recording" : "Pause recording"}
          disabled={!ready}
          className="size-10 shrink-0 px-0"
          onClick={() => {
            if (paused) recording.current?.resume();
            else recording.current?.pause();
            setPaused(!paused);
          }}
        >
          {paused ? <Mic className="size-4" /> : <Pause className="size-4" />}
        </Button>
      )}
      <Button
        type="button"
        variant="admin-primary"
        size="admin"
        aria-label="Send voice message"
        disabled={!ready}
        className="size-10 shrink-0 px-0"
        onClick={() => void finish()}
      >
        <SendHorizontal className="size-4" />
      </Button>
    </div>
  );
}

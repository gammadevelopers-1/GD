"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { clock, fileUrl, type ChatFile } from "@/lib/chat/messages";
import { cn } from "@/lib/utils";

const SPEEDS = [1, 1.5, 2];

let playing: HTMLAudioElement | null = null;
const saved = new Map<string, string>();

async function download(url: string) {
  const known = saved.get(url);
  if (known) return known;
  const response = await fetch(url);
  if (!response.ok) return null;
  const local = URL.createObjectURL(await response.blob());
  saved.set(url, local);
  return local;
}

export function VoiceNote({ file }: { file: ChatFile }) {
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const url = fileUrl(file);
  const [on, setOn] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const length = file.duration || 1;
  const bars = file.wave ?? [];

  // A saved copy starts at once and can jump to any point.
  useEffect(() => {
    const target = box.current;
    if (!target) return;
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      download(url)
        .then((local) => {
          const player = audio.current;
          if (local && player?.paused && !player.currentTime)
            player.src = local;
        })
        .catch(() => null);
    });
    watch.observe(target);
    return () => watch.disconnect();
  }, [url]);

  function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) return player.pause();
    if (playing && playing !== player) playing.pause();
    playing = player;
    player.playbackRate = speed;
    player.play().catch(() =>
      toast.error("This recording did not play. Try again.", {
        position: "top-center",
      }),
    );
  }

  function changeSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  }

  return (
    <div
      ref={box}
      data-no-swipe
      className="flex w-64 max-w-full items-center gap-2 px-1 py-0.5"
    >
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onEnded={(event) => {
          event.currentTarget.currentTime = 0;
          setTime(0);
          setOn(false);
        }}
      />
      <Button
        type="button"
        variant="admin-primary"
        size="admin"
        aria-label={on ? "Pause" : "Play voice message"}
        className="size-9 shrink-0 rounded-full px-0"
        onClick={toggle}
      >
        {on ? (
          <Pause className="size-3.5 fill-current" />
        ) : (
          <Play className="size-3.5 translate-x-px fill-current" />
        )}
      </Button>
      <div className="min-w-0 flex-1">
        <div className="has-focus-visible:ring-ring relative flex h-7 items-center gap-0.5 rounded has-focus-visible:ring-2">
          {bars.map((bar, index) => (
            <span
              key={index}
              aria-hidden
              className={cn(
                "min-w-0 flex-1 rounded-full",
                (index + 0.5) / bars.length <= time / length
                  ? "bg-gd-green-edge"
                  : "bg-black/20",
              )}
              style={{ height: `${Math.max(12, bar)}%` }}
            />
          ))}
          <Slider
            aria-label="Position"
            min={0}
            max={length}
            step={0.1}
            value={[Math.min(time, length)]}
            onValueChange={([value]) => {
              setTime(value);
              if (audio.current) audio.current.currentTime = value;
            }}
            className="absolute inset-0 h-full cursor-pointer opacity-0"
          />
        </div>
        <span className="text-[11px] text-black/45 tabular-nums">
          {clock(time > 0 ? time : length)}
        </span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Speed ${speed}x`}
        className="w-10 shrink-0 px-0 text-xs tabular-nums"
        onClick={changeSpeed}
      >
        {speed}x
      </Button>
    </div>
  );
}

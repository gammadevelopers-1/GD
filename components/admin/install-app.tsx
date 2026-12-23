"use client";

import { useState, useTransition } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import {
  type DeviceKind,
  deviceKind,
  installApp,
  usePush,
} from "@/lib/hooks/use-push";

const STEPS: Record<DeviceKind, string[]> = {
  apple: ["Tap the Share button.", "Tap Add to Home Screen.", "Tap Add."],
  android: [
    "Tap ⋮ at the top right of Chrome.",
    "Tap Install app or Add to home screen.",
    "Tap Install.",
  ],
  computer: [
    "Open this page in Chrome or Edge.",
    "Click the install icon at the right end of the address bar.",
    "Click Install.",
  ],
};

export function useInstall() {
  const { canInstall } = usePush();
  const [device, setDevice] = useState<DeviceKind | null>(null);
  const [pending, start] = useTransition();

  const install = () =>
    start(async () => {
      if (!canInstall) return setDevice(deviceKind());
      if (await installApp()) toast.success("App installed");
    });

  const steps = (
    <Dialog open={device !== null} onOpenChange={() => setDevice(null)}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Install the app</DialogTitle>
        </DialogHeader>
        <ol className="space-y-2.5">
          {(device ? STEPS[device] : []).map((step, index) => (
            <li key={step} className="flex items-center gap-3 text-sm">
              <span className="bg-muted grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold tabular-nums">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        {device === "apple" ? null : (
          <p className="text-muted-foreground text-[12.5px]">
            If Chrome shows Open in app, it is already installed.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );

  return { install, pending, steps };
}

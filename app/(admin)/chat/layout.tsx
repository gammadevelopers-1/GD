import { Suspense } from "react";

import { RoomList } from "@/components/admin/chat/room-list";
import { requireViewer } from "@/data/auth";
import { getRooms } from "@/data/chat-rooms";
import { FULL_BLEED } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

async function Rooms() {
  return <RoomList rooms={await getRooms(await requireViewer())} />;
}

export default function ChatLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div data-sales="page" className={cn(FULL_BLEED, "flex")}>
      <Suspense
        fallback={
          <div className="hidden w-60 shrink-0 border-r border-black/[0.07] lg:block" />
        }
      >
        <Rooms />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

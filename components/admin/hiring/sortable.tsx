"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { GripVertical, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A list of rows to drag into another order, by mouse, finger or keyboard.
export function SortableList<T extends { id: string }>({
  id,
  items,
  onMove,
  children,
}: {
  id: string;
  items: T[];
  onMove: (items: T[]) => void;
  children: (item: T, index: number) => React.ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        onMove(
          arrayMove(
            items,
            items.findIndex((item) => item.id === active.id),
            items.findIndex((item) => item.id === over.id),
          ),
        );
      }}
    >
      <SortableContext
        items={items.map((item) => item.id)}
        strategy={verticalListSortingStrategy}
      >
        <ol className="space-y-2">{items.map(children)}</ol>
      </SortableContext>
    </DndContext>
  );
}

export function SortableRow({
  id,
  number,
  onRemove,
  children,
}: {
  id: string;
  number: number;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "bg-muted relative grid grid-cols-[1.75rem_minmax(0,1fr)_2rem] items-start gap-x-2 rounded-2xl p-2.5 sm:p-3",
        isDragging && "bg-secondary z-10 shadow-lg",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move question ${number}`}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex h-9 cursor-grab touch-none items-center justify-center rounded-lg outline-none focus-visible:ring-3 active:cursor-grabbing md:h-8"
      >
        <GripVertical className="size-4" />
      </button>
      {children}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove question ${number}`}
        className="text-muted-foreground"
        onClick={onRemove}
      >
        <X />
      </Button>
    </li>
  );
}

// The buttons of a long dialog. They stay in view while the rest scrolls.
export function ModalFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-gd-panel sticky -bottom-4 z-10 -mx-5 -mb-4 flex items-center justify-end gap-2 border-t border-black/[0.07] px-5 py-3">
      {children}
    </div>
  );
}

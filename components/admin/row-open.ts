const OWN =
  "a, button, input, textarea, select, label, [role=checkbox], [data-stay]";

let closing = false;

// A click anywhere on the row follows its link marked with data-open.
export const rowOpen = {
  onPointerDown: () => {
    // This click only closes a menu that is open.
    closing = Boolean(
      document.querySelector('[aria-haspopup][aria-expanded="true"]'),
    );
  },
  onClick: (event: React.MouseEvent<HTMLElement>) => {
    const row = event.currentTarget;
    const target = event.target as Element;
    if (
      closing ||
      event.shiftKey ||
      !row.contains(target) ||
      target.closest(OWN) ||
      window.getSelection()?.type === "Range"
    )
      return;
    row.querySelector("a[data-open]")?.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
      }),
    );
  },
};

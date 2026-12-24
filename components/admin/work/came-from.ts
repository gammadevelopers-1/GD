import { useSyncExternalStore } from "react";

const KEY = "tasks_from";

// The list a task was opened from, filters included, for its back button.
export function rememberList() {
  try {
    sessionStorage.setItem(
      KEY,
      window.location.pathname + window.location.search,
    );
  } catch {
    return;
  }
}

function read() {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const never = () => () => {};

export function useCameFrom() {
  return useSyncExternalStore(never, read, () => null);
}

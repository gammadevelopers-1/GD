"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

export function useSteady<A extends unknown[], R>(work: (...args: A) => R) {
  const latest = useRef(work);
  useLayoutEffect(() => {
    latest.current = work;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

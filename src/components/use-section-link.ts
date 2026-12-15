"use client";

import { useEffect } from "react";

// Token data and verdicts arrive after Next has handled the URL fragment.
export function useSectionLink(id: string) {
  useEffect(() => {
    if (location.hash !== "#" + id) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [id]);
}

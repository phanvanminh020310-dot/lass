"use client";

import { useEffect, useRef } from "react";

export interface GlobalShortcutHandlers {
  readonly onCommandPalette: () => void;
  readonly onShortcutHelp: () => void;
  readonly onCreate?: () => void;
  readonly onFocusSearch?: () => void;
  readonly onGoTo?: (code: "a" | "s" | "i" | "t") => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  const chordPrefixRef = useRef<string | null>(null);
  const chordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        handlers.onCommandPalette();
        return;
      }

      if (isEditableTarget(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (chordPrefixRef.current === "g") {
        chordPrefixRef.current = null;
        if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
        if (key === "a" || key === "s" || key === "i" || key === "t") {
          event.preventDefault();
          handlers.onGoTo?.(key);
        }
        return;
      }

      if (key === "g" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        chordPrefixRef.current = "g";
        if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
        chordTimerRef.current = setTimeout(() => {
          chordPrefixRef.current = null;
        }, 900);
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        handlers.onShortcutHelp();
        return;
      }

      if (key === "c" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        handlers.onCreate?.();
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        handlers.onFocusSearch?.();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
    };
  }, [handlers]);
}

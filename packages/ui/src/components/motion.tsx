"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "../lib/utils.js";

export function PageFade({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div
      data-testid="page-fade"
      data-reduced-motion={reduced ? "true" : "false"}
      initial={reduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16, ease: "easeOut" }}
      className={cn("min-h-0 flex-1", className)}
    >
      {children}
    </motion.div>
  );
}

export function SlidePanel({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div
      data-reduced-motion={reduced ? "true" : "false"}
      initial={reduced ? { x: 0, opacity: 1 } : { x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={reduced ? { x: 0, opacity: 0 } : { x: 24, opacity: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function DialogFade({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div
      data-reduced-motion={reduced ? "true" : "false"}
      initial={reduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={reduced ? { duration: 0 } : { duration: 0.14, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

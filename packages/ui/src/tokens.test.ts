import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LINEAR_TOKENS } from "./tokens.js";
import { cn } from "./lib/utils.js";

describe("Linear design tokens (§5) & UI utils (M0-T05)", () => {
  it("defines all locked §5 light tokens in tokens.css", () => {
    const cssPath = fileURLToPath(new URL("./tokens.css", import.meta.url));
    const css = readFileSync(cssPath, "utf8");

    const requiredPairs: ReadonlyArray<readonly [string, string]> = [
      ["--bg", "#ffffff"],
      ["--surface-subtle", "#fafafb"],
      ["--sidebar", "#f7f7f8"],
      ["--border", "#ececee"],
      ["--border-strong", "#dcdce0"],
      ["--text", "#1b1b1f"],
      ["--text-muted", "#6b6f76"],
      ["--accent", "#5e6ad2"],
      ["--accent-hover", "#4f5bc2"],
      ["--accent-soft", "#eef0ff"],
      ["--success", "#1f9d55"],
      ["--warning", "#b7791f"],
      ["--danger", "#d64545"],
      ["--radius-control", "6px"],
      ["--radius-card", "10px"],
      ["--row-height", "36px"],
      ["--row-height-compact", "28px"],
      ["--topbar-height", "48px"],
      ["--sidebar-width", "232px"],
      ["--sidebar-width-collapsed", "56px"],
    ];

    const normalized = css.toLowerCase();
    for (const [variable, value] of requiredPairs) {
      expect(normalized).toContain(`${variable}: ${value}`);
    }
    expect(normalized).toContain(".dark");
    expect(normalized).toContain("cv11");
    expect(normalized).toContain("ss03");
    expect(LINEAR_TOKENS.accent).toBe("#5E6AD2");
  });

  it("merges Tailwind classes cleanly with cn()", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Over } from "./bits";

afterEach(cleanup);

describe("a box over the page", () => {
  it("holds the page behind still while it's open, and lets it go after", () => {
    const el = document.documentElement;
    el.style.overflow = "";
    const { unmount } = render(<Over label="Active users" onClose={() => {}}>x</Over>);
    expect(el.style.overflow).toBe("hidden");
    unmount();
    expect(el.style.overflow).toBe("");
  });
  it("the graph box is one size whichever month is picked, and its bars carry their numbers on a phone", () => {
    const css = readFileSync(path.resolve(__dirname, "admin.css"), "utf8");
    expect(css).toContain(".adm .card:has(.gc){height:min(100%,680px)}");
    expect(css).toMatch(/\.adm \.ch b\{display:none\}\.adm \.gc b\{display:block/);
  });
});

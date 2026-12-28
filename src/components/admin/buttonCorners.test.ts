import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// One corner for every button, the same as the search box and Filter (Brennan, 28 Dec 2026: "is the rounding of
// the Approve all button consistent with the other buttons"). Faces, the switch and the bars stay round.
describe("admin buttons share one corner", () => {
  const css = readFileSync(join(__dirname, "admin.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const last = (sel: string) => { const all = Array.from(css.matchAll(/([^{}]+)\{([^}]*)\}/g)).filter((r) => r[1].split(",").map((s) => s.trim()).includes(sel) && /border-radius/.test(r[2])); return all[all.length - 1]?.[2].match(/border-radius:([^;}]+)/)?.[1]; };
  it("the dark button, the quiet button, the pills and the send-by choice match the search box", () => {
    const box = last(".adm .fbtn");
    expect(box).toBe("10px");
    for (const sel of [".adm .go", ".adm .sec", ".adm .pills button", ".adm .way button", ".adm .pick", ".adm .top label"]) expect(`${sel} ${last(sel)}`).toBe(`${sel} ${box}`);
  });
});

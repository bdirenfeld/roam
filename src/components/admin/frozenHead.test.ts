import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The heading row stays while the list scrolls, like a frozen row in Excel (Brennan, 28 Dec 2026).
// It sits right under the search bar, which is also stuck: the two heights have to agree.
describe("a table's heading row stays put on a computer", () => {
  const css = readFileSync(join(__dirname, "admin.css"), "utf8");
  const wide = css.slice(css.lastIndexOf("@media(min-width:1160px){.adm .pick"));
  const px = (re: RegExp) => Number(wide.match(re)?.[1]);
  it("the headings stick, with a white background over the rows", () => {
    expect(wide).toMatch(/\.adm th\{position:sticky;top:\d+px;background:#fff;z-index:1\}/);
  });
  it("they stick exactly under the search bar", () => {
    const bar = px(/\.adm \.top label[^{]*\{height:(\d+)px\}/) + 2 * px(/\.adm \.top\{padding:(\d+)px 0\}/);
    expect(bar).toBeGreaterThan(0);
    expect(px(/\.adm th\{position:sticky;top:(\d+)px/)).toBe(bar);
  });
  it("the search bar is above the headings, and the list scrolls inside its own box", () => {
    expect(css).toContain(".adm main .mid{overflow:auto");
    expect(css).toMatch(/\.adm \.top\{position:sticky;top:0;background:#fff;padding:12px 0;z-index:2\}/);
  });
});

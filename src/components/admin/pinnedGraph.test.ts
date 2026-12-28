import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// A tile's window: the title and graph stay put, only the names scroll (Brennan, 28 Dec 2026).
// The window and its style live in two files; this reads both.
describe("a tile's window scrolls the names, not the graph", () => {
  const tsx = readFileSync(join(__dirname, "Dashboard.tsx"), "utf8");
  const css = readFileSync(join(__dirname, "admin.css"), "utf8");
  it("the names sit in their own box, after the graph", () => {
    const graph = tsx.indexOf('className="ch gc"'), box = tsx.indexOf('<div className="sc">'), names = tsx.indexOf('className="rw" onClick={() => openPerson(p)}');
    expect(graph).toBeGreaterThan(-1);
    expect(box).toBeGreaterThan(graph);
    expect(names).toBeGreaterThan(box);
  });
  it("that box scrolls and the window itself does not", () => {
    expect(css).toMatch(/\.adm \.card\.sw\{display:flex;flex-direction:column;overflow:hidden/);
    expect(css).toMatch(/\.adm \.card\.sw>\.sc\{[^}]*overflow-y:auto/);
  });
});

// A dropdown he had just used on his phone kept a heavy outline box (28 Dec 2026).
describe("dropdowns on a phone", () => {
  const css = readFileSync(join(__dirname, "admin.css"), "utf8");
  it("no outline box on a touch screen; a computer keeps its keyboard outline", () => {
    expect(css).toMatch(/@media\(hover:none\)\{\.adm select\.pick:focus,\.adm select\.pick:focus-visible\{outline:none\}\}/);
    expect(css).toMatch(/\.adm :focus-visible\{outline:2px solid #1A1A2E/);
  });
});

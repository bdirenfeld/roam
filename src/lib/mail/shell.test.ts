import { describe, it, expect } from "vitest";
import { ICON, esc, mailButton, mailShell, tripCard } from "./shell";

describe("the look every Roam email shares", () => {
  it("says it is Roam, a trip planner, and leads with the line an inbox shows", () => {
    const html = mailShell({ preview: "Hi <Ana>", inner: "<p>x</p>", foot: "f" });
    expect(html).toContain(`<img src="${ICON}"`);
    expect(html).toContain(">Roam</td>");
    expect(html).toContain(">Trip planner</td>");
    expect(html.indexOf("Hi &lt;Ana&gt;")).toBeLessThan(html.indexOf(">Roam</td>"));
    expect(html).toContain("<p>x</p>");
  });
  it("a button and a trip card never carry the reader's own markup", () => {
    expect(mailButton("Go <now>", "https://planwithroam.com/?a=1&b=2")).toContain('href="https://planwithroam.com/?a=1&amp;b=2"');
    expect(mailButton("Go <now>", "x")).toContain(">Go &lt;now&gt;</a>");
    expect(tripCard({ name: "<Rome>", dates: "1–3 May", cover: "http://x/a.jpg" })).not.toContain("url(");
    expect(tripCard({ name: "<Rome>", cover: "https://x/a').jpg" })).toContain("url('https://x/a%27%29.jpg')");
    expect(esc(`"<&>`)).toBe("&quot;&lt;&amp;&gt;");
  });
});

import { describe, it, expect } from "vitest";
import { parseCanada, parseUS, readFeed } from "./feeds";
import { canada, us } from "@/testing/advisoryFeeds";

describe("Canada's feed", () => {
  it("gives the level, the regional advisory and the official page", () => {
    const m = parseCanada(canada({ MX: { level: 2, regional: true, type: "Regional advisory increased" }, UA: { level: 4 } }))!;
    expect(m.get("MX")).toEqual({ source: "ca", country: "MX", level: 2, regional: 1, raising: true, link: "https://travel.gc.ca/destinations/mexico" });
    expect([m.get("UA")!.level, m.get("IT")!.level, m.get("IT")!.raising]).toEqual([4, 1, false]);
  });
  it("is refused when it is short, empty or not what it was", () => {
    const short = canada(); for (const k of Object.keys(short.data).slice(0, 60)) delete short.data[k];
    // Levels renumbered: the words no longer agree.
    const moved = canada(); for (const v of Object.values(moved.data) as { "advisory-state": number }[]) v["advisory-state"] += 1;
    for (const bad of [null, {}, [], "x", { data: null }, { data: [] }, short, moved]) expect(parseCanada(bad)).toBeNull();
  });
  it("one odd entry is left out, not fatal", () => {
    const f = canada(); (f.data.IT as { eng: object }).eng = {};
    const m = parseCanada(f)!;
    expect([m.has("IT"), m.has("FR")]).toEqual([false, true]);
  });
});
describe("the State Department's feed", () => {
  it("knows Austria from Australia, and areas above the country's own level", () => {
    const m = parseUS(us({ AT: { level: 1 }, AU: { level: 3, summary: "Reconsider travel to Australia due to x." }, PE: { level: 2, summary: "<b>Do Not Travel&nbsp;to</b> the Loreto Region" } }))!;
    expect([m.get("AT")!.level, m.get("AU")!.level, m.get("AU")!.regional, m.get("PE")!.regional]).toEqual([1, 3, 0, 4]);
  });
  it("keeps Gaza out of Israel, and the current page over an old one", () => {
    const row = (Title: string, code: string, page: string) => ({ Title, Category: [code], Summary: "", Link: `https://travel.state.gov/x/${page}.html` });
    const m = parseUS([...us(), row("Gaza - Level 4: Do Not Travel", "IS", "destination.xgz"), row("Tonga - Level 3: Reconsider Travel", "TN", "tonga-travel-advisory"), row("Mexico Travel Advisory - Level 2: Exercise Increased Caution", "MX", "destination.mex")])!;
    expect([m.get("IL")!.level, m.get("PS")!.level, m.get("TO")!.level, m.get("MX")!.level]).toEqual([1, 4, 1, 2]);
  });
  it("is refused when it is short or its words have changed", () => {
    for (const bad of [null, {}, [], us().slice(0, 100), us().map((x) => ({ ...x, Title: x.Title.replace("Level", "Tier") })), us().map((x) => ({ ...x, Link: "https://evil.example/" }))]) expect(parseUS(bad)).toBeNull();
  });
});
it("a feed that is down is nothing, not an error", async () => {
  expect(await readFeed("ca", async () => { throw new Error("down"); })).toBeNull();
  expect(await readFeed("ca", async () => new Response("<html>", { status: 200 }))).toBeNull();
  expect(await readFeed("ca", async () => new Response(JSON.stringify(canada()), { status: 500 }))).toBeNull();
  expect((await readFeed("ca", async () => new Response(JSON.stringify(canada()))))!.size).toBeGreaterThan(200);
});

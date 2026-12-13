import { describe, it, expect } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { cachedAirports, lookupAirports } from "./airportLookup";

const claude = (text: string, calls: string[]) => ({
  messages: { create: async (p: { messages: { content: string }[] }) => { calls.push(p.messages[0].content); return { model: "claude-haiku-4-5-20251001", usage: { input_tokens: 50, output_tokens: 10 }, content: [{ type: "text", text }] }; } },
}) as never;

describe("airports for the flights link (12 Dec 2026: New York's link had no destination)", () => {
  it("asks once for a destination with nothing cached, keeps the answer, and reads it from the cache after", async () => {
    const db = fakeDb({ find_cache: [] }) as never;
    const calls: string[] = [];
    expect(await lookupAirports(db, claude('{"airports":["JFK","LGA","EWR"]}', calls), "New York, NY", 40.71, -74.0)).toEqual(["JFK", "LGA", "EWR"]);
    expect(await cachedAirports(db, "new york, ny ")).toEqual(["JFK", "LGA", "EWR"]);
    expect(await lookupAirports(db, claude("{}", calls), "New York, NY", null, null)).toEqual(["JFK", "LGA", "EWR"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("New York, NY (40.7100, -74.0000)");
  });
  it("is null, not empty, when it can't ask (no client), so the caller can say so", async () => {
    expect(await lookupAirports(fakeDb({ find_cache: [] }) as never, null, "Lisbon", null, null)).toBeNull();
    expect(await lookupAirports(null, null, "  ", null, null)).toEqual([]);
  });
});

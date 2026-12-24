import { describe, expect, it } from "vitest";
import { NOT_SHARED, tripAtRoot, tripDoor } from "./door";

const ID = "e5ecd66f-2fdf-4d29-8956-f97b25a7c963";
const db = (trip: object | null, days: object[] = [], error: object | null = null) => ({
  from: (t: string) => ({ select: () => ({ eq: () => (t === "trips" ? { maybeSingle: async () => ({ data: trip, error }) } : { order: async () => ({ data: days }) }) }) }),
}) as unknown as Parameters<typeof tripDoor>[0];

describe("a trip's own address", () => {
  it("is only /trips/<id>", () => {
    expect(tripAtRoot(`/trips/${ID}`)).toBe(ID);
    expect(tripAtRoot(`/trips/${ID}/`)).toBe(ID);
    for (const p of ["/trips", "/trips/new", `/trips/${ID}/plan`, `/trips/${ID}/days/x`, "/trips/landing-sample"]) expect(tripAtRoot(p)).toBeNull();
  });
  it("opens the week on a computer and a day on a phone", async () => {
    const days = [{ id: "d1", date: "2099-01-04" }, { id: "d2", date: "2099-01-05" }];
    expect(await tripDoor(db({ id: ID }, days), ID, false)).toBe(`/trips/${ID}/plan`);
    expect(await tripDoor(db({ id: ID }, days), ID, true)).toBe(`/trips/${ID}/days/d1`);
    expect(await tripDoor(db({ id: ID }), ID, true)).toBeNull();
  });
  it("says so when the trip isn't theirs, but never when the database just failed", async () => {
    expect(await tripDoor(db(null), ID, true)).toBe(NOT_SHARED);
    await expect(tripDoor(db(null, [], { message: "down" }), ID, true)).rejects.toThrow("down");
  });
});

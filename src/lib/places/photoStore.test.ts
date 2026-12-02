import { describe, it, expect } from "vitest";
import { asPhotoCache, enough, MAX_PHOTOS, placePhotos, target, thumbLink, type PhotoIO, type Stored } from "./photoStore";

// The Google bill, 1 Dec 2026: 4,543 Places Photo requests in November for
// about 200 new places. These tests count the requests.

const LOC = (ref: string) => `https://lh3.googleusercontent.com/place-photos/${ref}=s1600-w800`;

function fakeIO(opts: { refs?: string[] | null; refuse?: Set<string>; stale?: Set<string>; failCopy?: Set<number>; allow?: number; held?: boolean } = {}) {
  const rows = new Map<string, Stored>();
  const calls = { resolve: [] as string[], details: 0, copy: 0, writes: 0 };
  let leased = opts.held ?? false;
  let allowance = opts.allow ?? Infinity;
  const io: PhotoIO = {
    read: async (gid) => (rows.has(gid) ? structuredClone(rows.get(gid)!) : null),
    claim: async () => (leased ? false : (leased = true)),
    write: async (gid, s) => { rows.set(gid, structuredClone(s)); calls.writes++; leased = false; },
    release: async () => { leased = false; },
    waitFor: async (gid) => (rows.has(gid) ? structuredClone(rows.get(gid)!) : null),
    details: async () => { calls.details++; return opts.refs === undefined ? ["r0", "r1", "r2", "r3", "r4"] : opts.refs; },
    resolve: async (ref) => {
      calls.resolve.push(ref);
      if (opts.stale?.has(ref)) return { location: null, status: 400 };
      if (opts.refuse?.has(ref)) return { location: null, status: 404 };
      return { location: LOC(ref), status: 302 };
    },
    copy: async (_gid, i, location) => { calls.copy++; return opts.failCopy?.has(i) ? null : { url: `https://store/${i}.jpg`, thumb: `https://store/${i}-t.jpg (${location.slice(-4)})` }; },
    allow: async () => allowance-- > 0,
  };
  return { io, rows, calls };
}

describe("placePhotos: each photo is bought from Google once, ever", () => {
  it("a place viewed again and again costs Google nothing after the first view", async () => {
    const { io, calls } = fakeIO();
    const first = await placePhotos("gid-rome-1", { want: 1, refs: ["r0", "r1", "r2", "r3"], refsComplete: true }, io);
    expect(first).toEqual([{ url: "https://store/0.jpg", thumb: expect.stringContaining("0-t.jpg") }]);
    for (let i = 0; i < 50; i++) await placePhotos("gid-rome-1", { want: 1, refs: ["r0"], refsComplete: true }, io);
    expect(calls.resolve).toEqual(["r0"]);
  });

  it("the gallery takes three photos at most, and only the ones not yet stored", async () => {
    const { io, calls } = fakeIO();
    await placePhotos("gid-rome-1", { want: 1, refs: ["r0", "r1", "r2", "r3", "r4"], refsComplete: true }, io);
    const all = await placePhotos("gid-rome-1", { want: 10, refs: ["r0", "r1", "r2", "r3", "r4"], refsComplete: true }, io);
    expect(all).toHaveLength(MAX_PHOTOS);
    expect(calls.resolve).toEqual(["r0", "r1", "r2"]);
    await placePhotos("gid-rome-1", { want: 3 }, io);
    expect(calls.resolve).toHaveLength(3);
  });

  it("a photo Google refuses is recorded as none and never asked for again", async () => {
    const { io, calls } = fakeIO({ refuse: new Set(["r1"]) });
    const got = await placePhotos("gid-x-123456", { want: 3, refs: ["r0", "r1", "r2"], refsComplete: true }, io);
    expect(got.map((s) => s?.url ?? null)).toEqual(["https://store/0.jpg", null, "https://store/2.jpg"]);
    for (let i = 0; i < 10; i++) await placePhotos("gid-x-123456", { want: 3, refs: ["r0", "r1", "r2"], refsComplete: true }, io);
    expect(calls.resolve).toEqual(["r0", "r1", "r2"]);
  });

  it("a copy that fails to store is also not retried (shown without the photo)", async () => {
    const { io, calls } = fakeIO({ failCopy: new Set([0]) });
    expect(await placePhotos("gid-x-123456", { want: 1, refs: ["r0"], refsComplete: true }, io)).toEqual([null]);
    await placePhotos("gid-x-123456", { want: 1, refs: ["r0"], refsComplete: true }, io);
    expect(calls.resolve).toEqual(["r0"]);
  });

  it("a stale reference gets one fresh Place Details, then one retry", async () => {
    const { io, calls } = fakeIO({ stale: new Set(["old0"]), refs: ["new0", "new1"] });
    const got = await placePhotos("gid-x-123456", { want: 3, refs: ["old0", "old1"], refsComplete: true }, io);
    expect(calls.details).toBe(1);
    expect(calls.resolve).toEqual(["old0", "new0", "new1"]);
    expect(got).toHaveLength(2); // the place has two
    await placePhotos("gid-x-123456", { want: 3 }, io);
    expect(calls.resolve).toHaveLength(3); // knows there are only two: nothing more to ask
  });

  it("a search result that only knows one reference asks Place Details (free) for the rest later", async () => {
    const { io, calls } = fakeIO({ refs: ["r0", "r1"] });
    await placePhotos("gid-x-123456", { want: 1, refs: ["r0"] }, io);
    expect(calls.details).toBe(0);
    await placePhotos("gid-x-123456", { want: 3 }, io);
    expect(calls.details).toBe(1);
    expect(calls.resolve).toEqual(["r0", "r1"]);
  });

  it("a place with no photos is asked about once", async () => {
    const { io, calls } = fakeIO({ refs: [] });
    expect(await placePhotos("gid-x-123456", { want: 1 }, io)).toEqual([]);
    await placePhotos("gid-x-123456", { want: 1 }, io);
    expect(calls.details).toBe(1);
    expect(calls.resolve).toEqual([]);
  });

  it("when Google is unavailable or the day's allowance is spent, nothing is recorded, so another day can try", async () => {
    const down = fakeIO({ refs: null });
    expect(await placePhotos("gid-x-123456", { want: 1 }, down.io)).toEqual([]);
    expect(down.rows.get("gid-x-123456")).toEqual({ slots: [], total: null });
    const spent = fakeIO({ allow: 0 });
    expect(await placePhotos("gid-x-123456", { want: 1, refs: ["r0"], refsComplete: true }, spent.io)).toEqual([]);
    expect(spent.calls.resolve).toEqual([]);
  });

  it("while another request is fetching the place, this one waits for it instead of buying the photo too", async () => {
    const { io, calls } = fakeIO({ held: true });
    expect(await placePhotos("gid-x-123456", { want: 1, refs: ["r0"], refsComplete: true }, io)).toEqual([]);
    expect(calls.resolve).toEqual([]);
  });

  it("the same photo asked for twice at once is fetched once", async () => {
    const { io, calls } = fakeIO();
    await Promise.all([1, 2, 3].map(() => placePhotos("gid-x-123456", { want: 1, refs: ["r0"], refsComplete: true }, io)));
    expect(calls.resolve).toEqual(["r0"]);
  });
});

describe("the pieces", () => {
  it("thumbLink sizes Google's image link down instead of asking Google again", () => {
    expect(thumbLink("https://lh3.googleusercontent.com/place-photos/AbC=s1600-w800")).toBe("https://lh3.googleusercontent.com/place-photos/AbC=w320");
    expect(thumbLink("https://lh5.googleusercontent.com/p/AbC=w800-h600")).toBe("https://lh5.googleusercontent.com/p/AbC=w320");
    expect(thumbLink("https://example.com/a.jpg=s1600")).toBeNull();
    expect(thumbLink("https://lh3.googleusercontent.com/place-photos/AbC")).toBeNull();
  });

  it("target and enough cap at three and at what the place has", () => {
    expect(target(10, null)).toBe(3);
    expect(target(10, 2)).toBe(2);
    expect(enough({ slots: [null], total: 1 }, 3)).toBe(true);
    expect(enough({ slots: [null], total: null }, 2)).toBe(false);
    expect(enough(null, 0)).toBe(true);
  });

  it("asPhotoCache writes the shape places.photo_cache has always had, never lapsing, and marks a finished gallery", () => {
    const c = asPhotoCache({ slots: [{ url: "u0", thumb: "t0" }, null, { url: "u2", thumb: "t2" }], total: 3 });
    expect(Object.keys(c).sort()).toEqual(["0", "2", "t0", "t2", "warmed"]);
    expect(c["0"]).toEqual({ url: "u0", until: "9999-12-31T00:00:00.000Z" });
    expect(c.t2.url).toBe("t2");
    expect(asPhotoCache({ slots: [{ url: "u0", thumb: "t0" }], total: null }).warmed).toBeUndefined();
  });
});

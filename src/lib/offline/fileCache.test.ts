import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  MAX_FILE_BYTES, SAVE_FILES_EVERY_MS, dueToSave, fileKey, indexKey, passesOf, pathOf, pathsToSave,
  readFile, readIndex, saveFiles, saveIndex, type FileStore, type IndexedAttachment,
} from "./fileCache";

function memStore() {
  const m = new Map<string, Response>();
  const store: FileStore = {
    match: async (k) => m.get(k)?.clone(),
    put: async (k, r) => { m.set(k, r); },
  };
  return { m, store };
}

const row = (over: Partial<IndexedAttachment>): IndexedAttachment => ({
  id: "a1", card_id: "c1", file_name: "booking.pdf", file_type: "application/pdf", file_url: null, file_path: null, created_at: "2026-12-01", ...over,
});

describe("which files a journey keeps", () => {
  it("every traveller's boarding pass on a flight card", () => {
    const cards = [
      { details: { travellers: [{ name: "Brennan", boarding_pass: { path: "t/c/pass-b.png", name: "pass", type: "image/png" } }, { name: "Isha", boarding_pass: { path: "t/c/pass-i.pdf", name: "pass", type: "application/pdf" } }, { name: "Sai" }] } },
      { details: { airline: "AC" } },
      { details: null },
    ];
    expect(passesOf(cards).map((p) => p.path)).toEqual(["t/c/pass-b.png", "t/c/pass-i.pdf"]);
  });

  it("an old public URL still gives its path; a row with neither gives none", () => {
    expect(pathOf({ file_path: null, file_url: "https://x.supabase.co/storage/v1/object/public/card-attachments/t1/My%20Booking.pdf" })).toBe("t1/My Booking.pdf");
    expect(pathOf({ file_path: "t1/a.pdf", file_url: "ignored" })).toBe("t1/a.pdf");
    expect(pathOf({ file_path: null, file_url: null })).toBe("");
  });

  it("passes and attachments, each once", () => {
    const passes = [{ path: "t/c/pass.png", name: "p", type: null }];
    expect(pathsToSave(passes, [row({ file_path: "t/c/pass.png" }), row({ file_path: "t/b/hotel.pdf" }), row({})])).toEqual(["t/c/pass.png", "t/b/hotel.pdf"]);
  });

  it("saves again only after half an hour (or if the clock went back)", () => {
    expect(dueToSave(null, 1000)).toBe(true);
    expect(dueToSave(1000, 1000 + SAVE_FILES_EVERY_MS - 1)).toBe(false);
    expect(dueToSave(1000, 1000 + SAVE_FILES_EVERY_MS)).toBe(true);
    expect(dueToSave(5000, 1000)).toBe(true);
  });
});

describe("saving and reading the copies", () => {
  it("copies only what is missing, skips failures and oversize files, and reads them back", async () => {
    const { m, store } = memStore();
    await store.put(fileKey("kept.png"), new Response(new Blob(["old"], { type: "image/png" })));
    const sign = vi.fn(async (paths: string[]) => new Map(paths.filter((p) => p !== "nolink.pdf").map((p) => [p, `https://signed/${p}`])));
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("broken.pdf")) return new Response("x", { status: 404 });
      if (url.endsWith("huge.pdf")) return new Response(new Blob([new Uint8Array(MAX_FILE_BYTES + 1)]));
      return new Response(new Blob(["PASS"], { type: "image/png" }));
    });
    const out = await saveFiles(store, ["kept.png", "pass.png", "nolink.pdf", "broken.pdf", "huge.pdf"], sign, fetcher);
    expect(out).toEqual({ saved: 1, skipped: 3 });
    expect(sign).toHaveBeenCalledWith(["pass.png", "nolink.pdf", "broken.pdf", "huge.pdf"]);
    expect(m.has(fileKey("huge.pdf"))).toBe(false);
    const blob = await readFile(store, "pass.png");
    expect(await blob!.text()).toBe("PASS");
    expect(blob!.type).toBe("image/png");
    expect(await readFile(store, "missing.pdf")).toBeNull();
  });

  it("nothing missing: no signing call at all", async () => {
    const { store } = memStore();
    await store.put(fileKey("a.png"), new Response("a"));
    const sign = vi.fn(async () => new Map<string, string>());
    expect(await saveFiles(store, ["a.png"], sign, vi.fn())).toEqual({ saved: 0, skipped: 0 });
    expect(sign).not.toHaveBeenCalled();
  });

  it("a signing call that throws skips everything instead of failing", async () => {
    const { store } = memStore();
    const out = await saveFiles(store, ["a.png", "b.png"], async () => { throw new Error("offline"); }, vi.fn());
    expect(out).toEqual({ saved: 0, skipped: 2 });
  });

  it("the journey's list round-trips; none saved reads as empty", async () => {
    const { store } = memStore();
    expect(await readIndex(store, "t1")).toEqual([]);
    await saveIndex(store, "t1", [row({ file_path: "t1/a.pdf" })]);
    expect((await readIndex(store, "t1"))[0].file_path).toBe("t1/a.pdf");
    expect(indexKey("t1")).not.toBe(fileKey("t1"));
  });
});

describe("the service worker leaves the files alone", () => {
  it("its version cleanup keeps every roam-files cache", () => {
    const sw = readFileSync(join(__dirname, "..", "..", "..", "public", "sw.js"), "utf8");
    expect(sw).toMatch(/!k\.startsWith\("roam-files"\)/);
  });
});

import { describe, it, expect } from "vitest";
import { KEEP, readCopy, saveCopy, toDrop } from "./tripStore";

/** What stays on the phone (20 Dec 2026, phone-first). */
const e = (user: string, n: number) => ({ key: `${user}:t${n}`, user, savedAt: n });

describe("trips kept on the phone", () => {
  it("another person's trips go when this person saves one", () => {
    expect(toDrop([e("isha", 1), e("me", 2)], "me", "me:t3")).toEqual(["isha:t1"]);
  });
  it("past the limit the oldest go, never the one being saved", () => {
    const all = Array.from({ length: KEEP + 2 }, (_, n) => e("me", n));
    const gone = toDrop(all, "me", "me:t0");
    expect(gone).toEqual(["me:t2", "me:t1"]);
    expect(all.length - gone.length).toBe(KEEP);
  });
  it("a phone that refuses storage gets no copy and no error", async () => {
    await expect(saveCopy("me", "t", {} as never)).resolves.toBeUndefined();
    await expect(readCopy("me", "t")).resolves.toBeNull();
  });
});

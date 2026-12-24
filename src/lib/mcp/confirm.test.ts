import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUuid } from "@/lib/help/message";
import { CONFIRM_MINUTES, confirmCode, confirms, idFor } from "./confirm";

const NOW = Date.parse("2026-12-24T17:00:00Z"), WHAT = ["send", [["ana", "Hi Ana"]]];
beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test"));
afterEach(() => vi.unstubAllEnvs());

describe("the confirm code", () => {
  it("fits only what it was shown for", () => {
    const code = confirmCode(WHAT, NOW);
    expect(confirms(code, WHAT, NOW + 60_000)).toBe(true);
    expect(confirms(code, ["send", [["ana", "Hi Ana!"]]], NOW)).toBe(false);
    expect(confirms(code, ["send", [["bo", "Hi Ana"]]], NOW)).toBe(false);
  });
  it("runs out, and can't be given a later time or made up", () => {
    const code = confirmCode(WHAT, NOW), later = NOW + (CONFIRM_MINUTES + 1) * 60_000;
    expect(confirms(code, WHAT, later)).toBe(false);
    expect(confirms(`${Math.floor(later / 1000).toString(36)}.${code.split(".")[1]}`, WHAT, later)).toBe(false);
    for (const x of ["", "yes", "a.b", `${code}.x`]) expect(confirms(x, WHAT, NOW)).toBe(false);
  });
  it("needs the server's key: another key's code is no good, and no key is an error", () => {
    const code = confirmCode(WHAT, NOW);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "other"); expect(confirms(code, WHAT, NOW)).toBe(false);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", ""); expect(() => confirmCode(WHAT, NOW)).toThrow();
  });
  it("gives each person one id per yes", () => {
    expect(isUuid(idFor("c", "ana"))).toBe(true);
    expect(idFor("c", "ana")).toBe(idFor("c", "ana"));
    expect(new Set([idFor("c", "ana"), idFor("c", "bo"), idFor("d", "ana")]).size).toBe(3);
  });
});

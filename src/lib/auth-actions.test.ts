// Signing out (23 Dec 2026): on this device, not on every one of them.
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ signOut: vi.fn(async () => ({ error: null })), redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut: h.signOut } }) }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/headers", () => ({ cookies: async () => ({}), headers: async () => new Headers() }));

import { signOut } from "./auth-actions";

it("signs out this device only, then shows sign-in", async () => {
  await signOut();
  expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(h.redirect).toHaveBeenCalledWith("/login");
});

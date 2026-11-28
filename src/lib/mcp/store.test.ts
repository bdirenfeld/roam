import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { fakeDb } from "@/testing/fakeDb";
import { registerClient, issueCode, redeemCode, refresh, userForToken, getClient } from "./store";
import { randomToken } from "./oauth";

const cb = "https://claude.ai/api/mcp/auth_callback";
const verifier = randomToken(40);
const challenge = createHash("sha256").update(verifier).digest("base64url");

async function signedIn() {
  const db = fakeDb() as never;
  const c = await registerClient(db, "Claude", [cb]);
  if ("error" in c) throw new Error(c.error);
  const code = (await issueCode(db, { clientId: c.id, userId: "brennan", redirectUri: cb, challenge }))!;
  return { db, clientId: c.id, code };
}

describe("the connector's sign-in records (28 Nov 2026)", () => {
  it("a client registers with its callback; a bad callback is refused", async () => {
    const db = fakeDb() as never;
    expect(await registerClient(db, "x", ["http://evil.example/cb"])).toEqual({ error: "invalid_redirect_uri" });
    const c = await registerClient(db, "Claude", [cb]);
    expect("id" in c && (await getClient(db, c.id))?.redirect_uris).toEqual([cb]);
  });
  it("code + verifier → tokens that sign in as the user; the code works once", async () => {
    const { db, clientId, code } = await signedIn();
    const t = await redeemCode(db, { code, clientId, redirectUri: cb, verifier });
    expect(t?.token_type).toBe("Bearer");
    expect(await userForToken(db, t!.access_token)).toBe("brennan");
    expect(await redeemCode(db, { code, clientId, redirectUri: cb, verifier })).toBeNull();
  });
  it("the wrong verifier, client or callback gets nothing", async () => {
    let s = await signedIn();
    expect(await redeemCode(s.db, { code: s.code, clientId: s.clientId, redirectUri: cb, verifier: randomToken(40) })).toBeNull();
    s = await signedIn();
    expect(await redeemCode(s.db, { code: s.code, clientId: "someone-else", redirectUri: cb, verifier })).toBeNull();
    s = await signedIn();
    expect(await redeemCode(s.db, { code: s.code, clientId: s.clientId, redirectUri: "https://other.example/cb", verifier })).toBeNull();
  });
  it("a refresh token gives a new pair and stops working; a refresh token is no access token", async () => {
    const { db, clientId, code } = await signedIn();
    const t = (await redeemCode(db, { code, clientId, redirectUri: cb, verifier }))!;
    expect(await userForToken(db, t.refresh_token)).toBeNull();
    const t2 = await refresh(db, t.refresh_token, clientId);
    expect(await userForToken(db, t2!.access_token)).toBe("brennan");
    expect(await refresh(db, t.refresh_token, clientId)).toBeNull();
  });
  it("no token, an unknown token, or an expired one: nobody", async () => {
    const db = fakeDb({ mcp_tokens: [{ token_hash: createHash("sha256").update("old").digest("hex"), kind: "access", user_id: "u", client_id: "c", expires_at: "2020-01-01T00:00:00Z" }] }) as never;
    expect(await userForToken(db, null)).toBeNull();
    expect(await userForToken(db, "nope")).toBeNull();
    expect(await userForToken(db, "old")).toBeNull();
  });
});

describe("locking a hand-made client's address (28 Nov 2026)", () => {
  it("the first Allow fixes it", async () => {
    const { lockRedirect } = await import("./store");
    const db = fakeDb({ mcp_clients: [{ id: "roam_muse", name: "Muse", redirect_uris: [] }] }) as never;
    await lockRedirect(db, "roam_muse", "https://muse.meta.com/cb");
    expect((await getClient(db, "roam_muse"))?.redirect_uris).toEqual(["https://muse.meta.com/cb"]);
  });
});

import { describe, it, expect, vi, afterEach } from "vitest";
import { inviteMail, looksLikeEmail, newShareToken, sendInviteMail } from "./send";

afterEach(() => vi.unstubAllGlobals());

describe("the journey invite email (5 Dec 2026: one email for the app and the AI connector)", () => {
  it("names the sender and the journey, carries the link, and replies go to the sender", () => {
    const m = inviteMail({ to: "arlene@example.com", url: "https://roam.example/journey/abc", senderName: "Ira", senderEmail: "ira@example.com", journey: "Silversea", start: "2027-01-04", end: "2027-01-15" });
    expect(m.to).toEqual(["arlene@example.com"]);
    expect(m.reply_to).toBe("ira@example.com");
    expect(m.subject).toContain("Ira");
    expect(m.text).toContain("https://roam.example/journey/abc");
    expect(m.html).toContain('href="https://roam.example/journey/abc"');
  });
  it("escapes the journey name in the html", () => {
    expect(inviteMail({ to: "a@b.co", url: "u", senderName: "<b>x</b>", journey: "J" }).html).not.toContain("<b>x</b>");
  });
  it("a share token is long and url-safe; addresses are checked loosely", () => {
    expect(newShareToken()).toMatch(/^[0-9a-f]{24}$/);
    expect(looksLikeEmail("a@b.co")).toBe(true);
    expect(looksLikeEmail("arlene")).toBe(false);
  });
  it("a refusal comes back in the provider's own words", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: "domain is not verified" }), { status: 403 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendInviteMail("k", inviteMail({ to: "a@b.co", url: "u", senderName: "s", journey: "j" }))).toEqual({ ok: false, status: 403, detail: "domain is not verified" });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    expect(await sendInviteMail("k", inviteMail({ to: "a@b.co", url: "u", senderName: "s", journey: "j" }))).toEqual({ ok: true });
  });
});

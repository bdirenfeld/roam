import { describe, it, expect } from "vitest";
import { REPLY_TO, adminMail, cleanSubject, subjectFor } from "./email";

describe("a message as an email", () => {
  it("keeps the words, links only Roam, and says how to stop them", () => {
    const m = adminMail({ to: "a@b.co", subject: "Roam", body: "Hi <b>Ana</b>, try: https://planwithroam.com.\nOr https://planwithroam.com.evil.co/x", from: "Roam <r@x.co>" });
    expect(m).toMatchObject({ from: "Roam <r@x.co>", to: ["a@b.co"], reply_to: REPLY_TO, subject: "Roam" });
    expect(m.html).toContain('<a href="https://planwithroam.com" style="color:#1A1A2E">https://planwithroam.com</a>.<br>');
    expect(m.html).toContain("Hi &lt;b&gt;Ana&lt;/b&gt;");
    expect(m.html.match(/<a /g)).toHaveLength(1);
    expect(m.text).toBe("Hi <b>Ana</b>, try: https://planwithroam.com.\nOr https://planwithroam.com.evil.co/x\n\nDon't want emails from Roam? Reply stop.\n");
  });
  it("names the trip in the subject only when the message is about it", () => {
    expect([subjectFor("Sign in", null), subjectFor("Plan", " Tuscany\n2027 "), subjectFor("First trip", null), subjectFor("Next trip", "Rome"), subjectFor("Note", "Rome")]).toEqual(["Your Roam account", "Tuscany 2027", "Roam", "Roam", "Roam"]);
  });
  it("a subject is one line and never blank", () => {
    expect([cleanSubject(" Hi\r\nBcc: x@y.z "), cleanSubject("  "), cleanSubject(3)]).toEqual(["Hi Bcc: x@y.z", null, null]);
  });
});

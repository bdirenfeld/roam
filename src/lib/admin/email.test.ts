import { SIGNATURE_HTML } from "@/lib/mail/signature";
import { describe, it, expect } from "vitest";
import { FROM_NAME, REPLY_TO, adminMail, buttonFor, cleanSubject, subjectFor } from "./email";

it("carries their own link to stop, and says to reply when there isn't one", () => {
  const link = "https://planwithroam.com/stop?u=1&k=2";
  const m = adminMail({ to: "a@b.co", subject: "s", body: "Hi Ana.", stop: link });
  expect(m.text).toContain(`Stop emails from Roam: ${link}`);
  expect(m.html).toContain(`<a href="https://planwithroam.com/stop?u=1&amp;k=2" style="color:inherit">Stop emails from Roam</a>`);
  expect(m.text).not.toContain("Reply stop");
  expect(adminMail({ to: "a@b.co", subject: "s", body: "Hi Ana." }).text).toContain("Reply stop.");
});

describe("a message as an email", () => {
  const body = "Hi <b>Ana</b>, 3 of your 11 days are still open. Plan my trip can fill them in: https://planwithroam.com/trips/t1/map?plan=1\nOr https://planwithroam.com.evil.co/x";
  it("is in Roam's look: the link is one button, only Roam is linked, and it says who it's from and how to stop", () => {
    const m = adminMail({ to: "a@b.co", subject: "Roam", body, joined: "2026-12-24T23:04:00Z", trip: { name: "Japan <2027>", dates: "12–22 Mar 2027", cover: "https://x.co/a b.jpg" } });
    expect(m).toMatchObject({ from: `${FROM_NAME} <admin@planwithroam.com>`, to: ["a@b.co"], reply_to: REPLY_TO, subject: "Roam" });
    expect(m.html).toContain("Hi &lt;b&gt;Ana&lt;/b&gt;, 3 of your 11 days are still open. Plan my trip can fill them in.<br>Or https://planwithroam.com.evil.co/x</p>");
    // One link of the message's own (the button); the rest are his signature's.
    expect(m.html.replace(SIGNATURE_HTML, "").match(/<a /g)).toHaveLength(1);
    expect(m.html).toContain(SIGNATURE_HTML);
    expect(m.html).toContain('<a href="https://planwithroam.com/trips/t1/map?plan=1"');
    expect(m.html).toContain(">Open Plan my trip</a>");
    expect(m.html).toContain("Japan &lt;2027&gt;");
    expect(m.html).toContain("url('https://x.co/a%20b.jpg')");
    expect(m.html).toContain("Trip planner");
    // His own signature (31 Dec 2026), then the line about replying, in that order.
    expect(m.html).toContain('src="https://planwithroam.com/mail/roam-icon.png"');
    expect(m.html.indexOf("Best regards,")).toBeGreaterThan(m.html.indexOf("Open Plan my trip"));
    expect(m.html.indexOf("Reply to this email to reach me.")).toBeGreaterThan(m.html.indexOf("Founder, Roam"));
    expect(m.html).not.toContain("Brennan, Roam");
    expect(m.html).toContain("You signed up for Roam on 24 Dec 2026 as a@b.co.<br>Don't want emails from Roam? Reply stop.");
    // What an inbox shows under the subject is the message, not the header.
    expect(m.html.indexOf("Hi &lt;b&gt;Ana")).toBeLessThan(m.html.indexOf("Trip planner"));
    expect(m.text).toBe(`${body}\n\nBest regards,\n\nBrennan Direnfeld\nFounder, Roam\nplanwithroam.com\n\nReply to this email to reach me.\n\nDon't want emails from Roam? Reply stop.\n`);
  });
  it("with no link there is no button, and with no sign-up date no line about it", () => {
    const m = adminMail({ to: "a@b.co", subject: "Roam", body: "Hi Ana.", from: "Roam <r@x.co>" });
    expect(m.from).toBe("Roam <r@x.co>");
    expect(m.html.replace(SIGNATURE_HTML, "")).not.toContain("<a ");
    expect(m.html).not.toContain("You signed up");
  });
  it("a sentence that ends before the link keeps its own ending", () => {
    expect(adminMail({ to: "a@b.co", subject: "s", body: "Where next? https://planwithroam.com/trips/new" }).html).toContain(">Where next?</p>");
    expect(adminMail({ to: "a@b.co", subject: "s", body: "Start here: https://planwithroam.com/trips/new." }).html).toContain(">Start here.</p>");
  });
  it("the button says where it goes", () => {
    expect(["https://planwithroam.com/trips/new", "https://planwithroam.com/trips/t1/map?plan=1", "https://planwithroam.com/?signin=1", "https://planwithroam.com/trips/t1", "https://planwithroam.com/connect", "nope"].map(buttonFor))
      .toEqual(["Start a trip", "Open Plan my trip", "Sign in", "Open your trip", "Open Roam", "Open Roam"]);
  });
  it("each time a message is warranted has its standard subject, in their name, with no countdown", () => {
    const trip = { name: " Japan\n2027 ", country: "Japan", start: "2027-03-12", end: "2027-03-22" };
    expect([subjectFor("Sign in", { first: "Ana" }), subjectFor("First trip", { first: "Ana" }), subjectFor("Plan", { first: "Ana", trip }), subjectFor("Next trip", { first: "Ana", trip }), subjectFor("Note", { first: "Ana", trip })])
      .toEqual(["Ana, your Roam account is ready", "Where to first, Ana?", "Your Japan trip, 12–22 Mar", "Where to next, Ana?", "Roam"]);
    expect([subjectFor("Sign in", { first: "there" }), subjectFor("First trip"), subjectFor("Next trip", { first: null })]).toEqual(["Your Roam account is ready", "Where to first?", "Where to next?"]);
    expect([subjectFor("Plan", { trip: { ...trip, country: "" } }), subjectFor("Plan", { trip: { name: "Rome", country: null, start: null, end: null } }), subjectFor("Plan", {})]).toEqual(["Japan 2027, 12–22 Mar", "Rome", "Roam"]);
  });
  it("a subject is one line and never blank", () => {
    expect([cleanSubject(" Hi\r\nBcc: x@y.z "), cleanSubject("  "), cleanSubject(3)]).toEqual(["Hi Bcc: x@y.z", null, null]);
  });
});

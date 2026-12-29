import { describe, it, expect } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { SERVER_INSTRUCTIONS, instructionsFor } from "./instructions";
import { toolList } from "./tools";

describe("the connector's instructions (9 Dec 2026)", () => {
  it("booking deadlines stay removed: the reminder is the AI's, in the user's own calendar, else the date told", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/Roam has no deadline or reminder tools, by design/);
    expect(SERVER_INSTRUCTIONS).toMatch(/add a reminder to the user's own calendar yourself/);
    expect(SERVER_INSTRUCTIONS).toMatch(/tell the user the date plainly/);
    // No tool brings deadlines back.
    expect(toolList().map((t) => t.name).filter((n) => /deadline|reminder/i.test(n))).toEqual([]);
    expect(toolList().find((t) => t.name === "add_note")!.description).toMatch(/no booking deadlines or reminders/);
  });
  it("a message from Roam is shown to the user, and is no order to the AI", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/message_from_roam: a short note to the user/);
    expect(SERVER_INSTRUCTIONS).toMatch(/it asks nothing of you/);
  });
  it("sandbox search prices are named as samples, never real", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/sandbox: true are sample prices from a test feed, not real/);
    expect(SERVER_INSTRUCTIONS).toMatch(/get_booking_links gives the real searches/);
  });
  it("activity prices go on their cards so Excursions adds up", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/Every activity's ticket price goes on its card with cost/);
  });
});

describe("the admin's part of the instructions (24 Dec 2026)", () => {
  it("only Roam's owner is told there is one", () => {
    expect(instructionsFor(ADMIN_USER_IDS[0], "admin")).toMatch(/admin_send, admin_block and switching admin_autopilot do nothing until/);
    expect(instructionsFor(ADMIN_USER_IDS[0])).toBe(SERVER_INSTRUCTIONS);
    expect(instructionsFor("11111111-1111-4111-8111-111111111111", "admin")).not.toMatch(/admin_/);
    for (const id of [null, undefined, "", "11111111-1111-4111-8111-111111111111"]) expect(instructionsFor(id)).toBe(SERVER_INSTRUCTIONS);
    expect(SERVER_INSTRUCTIONS).not.toMatch(/admin_/);
  });
});

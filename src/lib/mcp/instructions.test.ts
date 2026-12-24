import { describe, it, expect } from "vitest";
import { SERVER_INSTRUCTIONS } from "./instructions";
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

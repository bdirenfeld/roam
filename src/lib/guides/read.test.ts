import { describe, it, expect, vi } from "vitest";
import { readGuide, tripLine, GuideReadError } from "./read";

const TRIP = { title: "Dad's cruise", destination: "Caribbean", start_date: "2027-01-04", end_date: "2027-01-15" };
const fake = (text: string) => {
  const create = vi.fn().mockResolvedValue({ content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 }, model: "m" });
  return { client: { messages: { create } } as never, create };
};

describe("readGuide", () => {
  it("sends a PDF as a document with the trip's dates, and returns the tidied guide", async () => {
    const { client, create } = fake('{"title":"Silversea tour booklet","places":[{"name":"Willemstad","date":"2027-01-10","groups":[{"label":"Highlight experiences","kind":"tour","items":[{"name":"Trolley Train","sub":"1½ hr"}]}]}]}');
    const out = await readGuide(client, { kind: "pdf", base64: "AAA" }, TRIP);
    expect(out.title).toBe("Silversea tour booklet");
    expect(out.content.places[0].groups[0].items[0].name).toBe("Trolley Train");
    const msg = create.mock.calls[0][0];
    expect(msg.messages[0].content[0]).toMatchObject({ type: "document" });
    expect(msg.messages[0].content[1].text).toContain("2027-01-04 to 2027-01-15");
    expect(msg.max_tokens).toBe(16000);
  });

  it("sends pasted text as text", async () => {
    const { client, create } = fake('{"places":[{"name":"Villa","groups":[{"label":"Eat","kind":"place","items":[{"name":"Trattoria"}]}]}]}');
    await readGuide(client, { kind: "text", text: "Try the trattoria" }, TRIP);
    expect(create.mock.calls[0][0].messages[0].content[0].text).toContain("Try the trattoria");
  });

  it("refuses a file with nothing in it", async () => {
    const { client } = fake("I couldn't find anything.");
    await expect(readGuide(client, { kind: "text", text: "hello" }, TRIP)).rejects.toBeInstanceOf(GuideReadError);
  });
});

describe("tripLine", () => {
  it("names the trip and its dates", () => {
    expect(tripLine(TRIP)).toBe('The trip: "Dad\'s cruise", Caribbean, 2027-01-04 to 2027-01-15. Use these dates for any day the guide names without a year.');
  });
});

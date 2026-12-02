import { describe, it, expect } from "vitest";
import { calendarTarget, shouldAskOnOpen, eventTitle, askPreview, cardZone, bookByLine, pickerValue } from "./calendarAsk";

// 10 Jan 2027, 10:00 in Tokyo = 01:00 UTC = 9 Jan, 8:00 PM in Toronto.
const GHIBLI = { due_at: "2027-01-10T01:00:00.000Z", time_zone: "Asia/Tokyo" };

describe("calendar ask (2 Dec 2026, flow mock v3b)", () => {
  it("sends an iPhone or Mac to Apple Calendar, Android to Google, and lets a PC choose", () => {
    expect(calendarTarget("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)")).toBe("webcal");
    expect(calendarTarget("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("webcal");
    expect(calendarTarget("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe("google");
    expect(calendarTarget("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("choose");
  });

  it("asks on opening a trip only for the owner, with deadlines to come, no calendar yet, never dismissed", () => {
    const yes = { owner: true, hasToken: false, dismissed: false, upcoming: 1 };
    expect(shouldAskOnOpen(yes)).toBe(true);
    expect(shouldAskOnOpen({ ...yes, owner: false })).toBe(false);
    expect(shouldAskOnOpen({ ...yes, hasToken: true })).toBe(false);
    expect(shouldAskOnOpen({ ...yes, dismissed: true })).toBe(false);
    expect(shouldAskOnOpen({ ...yes, upcoming: 0 })).toBe(false);
  });

  it("names the event Book X, without doubling a title that already says Book", () => {
    expect(eventTitle("Ghibli Museum tickets")).toBe("Book Ghibli Museum tickets");
    expect(eventTitle("Book flights to Tokyo")).toBe("Book flights to Tokyo");
    expect(eventTitle("Bookshop tour")).toBe("Book Bookshop tour");
  });

  it("previews the reminder on the viewer's clock with the seller's time beside it", () => {
    expect(askPreview(GHIBLI, "America/Toronto")).toBe("Sat 9 Jan · 8:00 PM (10:00 AM in Tokyo)");
    expect(askPreview(GHIBLI, "Asia/Tokyo")).toBe("Sun 10 Jan · 10:00 AM");
    expect(askPreview({ ...GHIBLI, time_zone: null }, "America/Toronto")).toBe("Sat 9 Jan · 8:00 PM");
  });

  it("enters a card's Book by in its own zone, else the trip's usual one, else the viewer's", () => {
    expect(cardZone({ time_zone: "Europe/Rome" }, [{ time_zone: "Asia/Tokyo" }], "America/Toronto")).toBe("Europe/Rome");
    expect(cardZone(null, [{ time_zone: "Asia/Tokyo" }, { time_zone: "Asia/Tokyo" }, { time_zone: "Europe/Rome" }, { time_zone: null }], "America/Toronto")).toBe("Asia/Tokyo");
    expect(cardZone(null, [], "America/Toronto")).toBe("America/Toronto");
  });

  it("reads on the card as the seller's time, plus yours when it differs", () => {
    expect(bookByLine(GHIBLI.due_at, "Asia/Tokyo", "America/Toronto")).toEqual({ there: "10 Jan, 10:00 AM Tokyo", here: "9 Jan, 8:00 PM your time" });
    expect(bookByLine(GHIBLI.due_at, "Asia/Tokyo", "Asia/Tokyo")).toEqual({ there: "10 Jan, 10:00 AM", here: null });
    expect(bookByLine(GHIBLI.due_at, null, "America/Toronto")).toEqual({ there: "9 Jan, 8:00 PM", here: null });
  });

  it("opens the picker on the deadline's own date and time in its zone", () => {
    expect(pickerValue(GHIBLI.due_at, "Asia/Tokyo")).toEqual({ date: "2027-01-10", time: "10:00" });
    expect(pickerValue(GHIBLI.due_at, "America/Toronto")).toEqual({ date: "2027-01-09", time: "20:00" });
  });
});

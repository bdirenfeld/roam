// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { askOpenCard, onOpenCard } from "./openCard";

describe("opening a booking's card from Bookings", () => {
  it("the screen that holds the card takes it, once", () => {
    const first = vi.fn((id: string) => id === "a"), second = vi.fn(() => true);
    const off1 = onOpenCard(first), off2 = onOpenCard(second);
    expect(askOpenCard("a")).toBe(true);
    expect(second).not.toHaveBeenCalled();
    off1(); off2();
  });
  it("nobody holds it, or nobody is there: the caller goes to its day", () => {
    const off = onOpenCard(() => false);
    expect(askOpenCard("b")).toBe(false);
    off();
    expect(askOpenCard("b")).toBe(false);
  });
});

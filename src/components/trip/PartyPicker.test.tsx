// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import PartyPicker from "./PartyPicker";

afterEach(cleanup);

describe("PartyPicker", () => {
  it("one line until tapped, then adults, each kid's age and seniors (Japan: two adults, kids 10, 8 and 5)", () => {
    render(<PartyPicker party={{ adults: 2, seniors: 0, kids: [10, 8, 5] }} onChange={vi.fn()} labelClass="" />);
    expect(document.body.textContent).toContain("2 adults · 3 kids (10, 8, 5)");
    expect(screen.queryByText("Adults")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Travellers/ }));
    expect(screen.getByText("Adults")).toBeTruthy();
    expect(screen.getByText("Seniors")).toBeTruthy();
    expect(screen.getByLabelText("Kid 1's age").textContent).toContain("10 yrs");
    expect(screen.getByLabelText("Kid 3's age").textContent).toContain("5 yrs");
  });

  it("adds a kid with an age to set, changes an age, adds a senior", () => {
    const onChange = vi.fn();
    render(<PartyPicker party={{ adults: 2, seniors: 0, kids: [10] }} onChange={onChange} labelClass="" />);
    fireEvent.click(screen.getByRole("button", { name: /Travellers/ }));
    fireEvent.click(screen.getByLabelText("More kids"));
    expect(onChange).toHaveBeenLastCalledWith({ adults: 2, seniors: 0, kids: [10, 8] });
    fireEvent.click(screen.getByLabelText("Kid 1's age"));
    fireEvent.click(screen.getByRole("option", { name: "11 yrs" }));
    expect(onChange).toHaveBeenLastCalledWith({ adults: 2, seniors: 0, kids: [11] });
    fireEvent.click(screen.getByLabelText("More seniors"));
    expect(onChange).toHaveBeenLastCalledWith({ adults: 2, seniors: 1, kids: [10] });
  });

  it("never lets the trip have nobody on it", () => {
    render(<PartyPicker party={{ adults: 1, seniors: 0, kids: [] }} onChange={vi.fn()} labelClass="" />);
    expect(screen.getByText("1 adult")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Travellers/ }));
    expect((screen.getByLabelText("Fewer adults") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText("Kid 1's age")).toBeNull();
  });

  it("a kid's age opens a short list under it, not the phone's full-screen picker (Brennan, 20 Dec 2026)", () => {
    render(<PartyPicker party={{ adults: 2, seniors: 0, kids: [8] }} onChange={vi.fn()} labelClass="" />);
    fireEvent.click(screen.getByRole("button", { name: /Travellers/ }));
    expect(document.querySelector("select")).toBeNull();
    expect(screen.queryByTestId("age-list")).toBeNull();
    fireEvent.click(screen.getByLabelText("Kid 1's age"));
    const list = screen.getByTestId("age-list");
    // On the page itself, so a card with rounded, clipped corners (Settings) cannot cut it off.
    expect(list.parentElement).toBe(document.body);
    expect(list.className).toContain("fixed");
    expect(parseInt(list.style.maxHeight)).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("option", { name: "3 yrs" }));
    expect(screen.queryByTestId("age-list")).toBeNull();
  });

  it("4 adults and nobody else can go down to 3 (Don, Nov 2026: the minus was greyed out)", () => {
    const onChange = vi.fn();
    render(<PartyPicker party={{ adults: 4, seniors: 0, kids: [] }} onChange={onChange} labelClass="" />);
    fireEvent.click(screen.getByRole("button", { name: /Travellers/ }));
    const fewer = screen.getByLabelText("Fewer adults") as HTMLButtonElement;
    expect(fewer.disabled).toBe(false);
    fireEvent.click(fewer);
    expect(onChange).toHaveBeenLastCalledWith({ adults: 3, seniors: 0, kids: [] });
  });
});

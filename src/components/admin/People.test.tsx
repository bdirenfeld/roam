// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
afterEach(cleanup);
import { PeopleList } from "./People";
import { person, snap, trip } from "./fixture";
import { buildModel } from "@/lib/admin/model";

// The phone's people list left out where someone lives (Brennan, 28 Dec 2026): the computer's table has City, Province, Country.
describe("the phone's people list says where each person lives", () => {
  const T = "2026-12-24";
  const lives = { address: "", city: "London", region: "Ontario", country: "Canada", passport: "" };
  const m = buildModel(snap([{ ...person({ id: "a", name: "Ana" }), lives }, person({ id: "b", name: "Bo" })], [trip({ owner: "a" })]), T, []);

  it("one line under the name: city, province, country", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} />);
    expect(screen.getByText("London, Ontario, Canada")).toBeTruthy();
  });
  it("no line for someone who hasn't said", () => {
    render(<PeopleList m={m} rows={m.people.filter((p) => p.id === "b")} sel={null} wide={false} pick={() => {}} />);
    expect(screen.getByText("Bo").closest("button")!.querySelectorAll(".l")).toHaveLength(3);
  });
});

// Email on the list, and the plainer names (Brennan, 28 Dec 2026).
describe("the people list shows each person's email", () => {
  const T = "2026-12-24";
  const m = buildModel(snap([person({ id: "a", name: "Ana", email: "ana@example.com", active: [T] }), person({ id: "b", name: "Bo", email: null })], [trip({ owner: "a" })]), T, []);

  it("a computer: an Email column after Person, then Status, and Last active at the end", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide pick={() => {}} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Person", "Email", "Status", "City", "Province", "Country", "Next step", "Last active"]);
    expect(screen.getByText("Ana").closest("tr")!.children[1].textContent).toBe("ana@example.com");
    expect(screen.getByText("Bo").closest("tr")!.children[1].textContent).toBe("");
  });
  it("a phone: the email on its own line under the name, and none for someone without one", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} />);
    const lines = (name: string) => Array.from(screen.getByText(name).closest("button")!.querySelectorAll(".l")).map((l) => l.textContent);
    expect(lines("Ana")[1]).toBe("ana@example.com");
    expect(lines("Ana")[0]).toBe("AnaActive today");
    expect(lines("Bo").join(" ")).not.toContain("@");
  });
});

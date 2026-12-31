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

  it("a computer: Person, Email, what they're doing, then where they live", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide pick={() => {}} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Person", "Email", "Stage", "Needs attention", "Last active", "City", "Province", "Country"]);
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

// Stage and Needs attention: one question each (Brennan, 28 Dec 2026). The old column mixed counts, trip names and labels.
describe("the people list says each person's stage, and separately whether they need attention", () => {
  const T = "2026-12-24";
  const m = buildModel(snap([
    person({ id: "a", name: "Ana", active: ["2026-12-01"] }), person({ id: "b", name: "Bo", active: [T] }), person({ id: "c", name: "Cy", in: false, joined: "2026-12-10" }),
  ], [trip({ id: "t1", owner: "a", title: "Italy", worked: ["2026-11-01"] }), trip({ id: "t2", owner: "a", title: "Japan", days: 3, filled: 3 }), trip({ id: "t3", owner: "b", days: 8, filled: 8 })]), T, []);
  const STAGES = ["Sign in", "First trip", "Plan", "Travel", "Next trip"];

  it("a computer: the stage is one of five words, never a trip's name or a count; attention is Yes or No", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide pick={() => {}} />);
    const cells = (name: string) => Array.from(screen.getByText(name).closest("tr")!.children).map((c) => c.textContent);
    expect([cells("Ana")[2], cells("Ana")[3]]).toEqual(["Plan", "Yes"]);
    expect([cells("Bo")[2], cells("Bo")[3]]).toEqual(["Travel", "No"]);
    expect([cells("Cy")[2], cells("Cy")[3]]).toEqual(["Sign in", "Yes"]);
    for (const p of m.people) { expect(STAGES).toContain(cells(p.label)[2]); expect(["Yes", "No"]).toContain(cells(p.label)[3]); }
  });
  it("a phone: the stage under the email, and Needs attention beside it only for a yes", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} />);
    const line = (name: string) => screen.getByText(name).closest("button")!.querySelectorAll(".l")[2].textContent;
    expect(line("Ana")).toBe("PlanNeeds attention");
    expect(line("Bo")).toBe("Travel");
  });
});

// A stage's own list: every row would say the same word, so it goes; Needs attention moves up beside the email
// and never adds a line of its own (Brennan, 28 Dec 2026: "makes it look taller and not good").
describe("on a stage's own list the repeated word is left out", () => {
  const T = "2026-12-24";
  const m = buildModel(snap([person({ id: "a", name: "Ana", active: ["2026-12-01"] }), person({ id: "b", name: "Bo", active: [T] })],
    [trip({ id: "t1", owner: "a", worked: ["2026-11-01"] }), trip({ id: "t2", owner: "b", worked: ["2026-12-01", T] })]), T, []);
  const lines = (name: string) => Array.from(screen.getByText(name).closest("button")!.querySelectorAll(".l")).map((l) => l.textContent);
  it("a phone: no stage line, and the same number of lines whether or not they need attention", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} hideStage />);
    expect(lines("Ana")[1]).toBe(`${m.people.find((p) => p.label === "Ana")!.email}Needs attention`);
    expect(lines("Bo")[1]).toBe(m.people.find((p) => p.label === "Bo")!.email);
    expect(lines("Ana").length).toBe(lines("Bo").length);
    expect(lines("Ana").join(" ")).not.toContain("Plan");
  });
  it("the mixed list still says it", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} />);
    expect(lines("Ana")[2]).toBe("PlanNeeds attention");
  });
});

describe("sorting People by a column (31 Dec 2026)", () => {
  const T2 = "2026-12-24";
  const m2 = buildModel(snap([person({ id: "a", name: "Cy", email: "cy@example.com" }), person({ id: "b", name: "Ana", email: "ana@example.com" }), person({ id: "c", name: "Bo", email: "bo@example.com" })]), T2, []);
  const order = () => Array.from(document.querySelectorAll("tbody tr td:first-child button.t > span:last-of-type")).map((el) => el.textContent);
  it("a click on a heading sorts by it, a second click flips it, and the heading says so", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    render(<PeopleList m={m2} rows={m2.people} sel={null} wide pick={() => {}} />);
    const before = order();
    await userEvent.click(screen.getByRole("button", { name: "Person" }));
    expect(order()).toEqual(["Ana", "Bo", "Cy"]);
    expect(screen.getByRole("columnheader", { name: /Person/ })).toHaveAttribute("aria-sort", "ascending");
    await userEvent.click(screen.getByRole("button", { name: /Person/ }));
    expect(order()).toEqual(["Cy", "Bo", "Ana"]);
    await userEvent.click(screen.getByRole("button", { name: "Email" }));
    expect(order()).toEqual(["Ana", "Bo", "Cy"]);
    expect(screen.getByRole("columnheader", { name: /Person/ })).toHaveAttribute("aria-sort", "none");
    expect(before.length).toBe(3);
  });
});

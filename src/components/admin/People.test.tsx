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
    expect(screen.getByText("Bo").closest("button")!.querySelectorAll(".l")).toHaveLength(2);
  });
});

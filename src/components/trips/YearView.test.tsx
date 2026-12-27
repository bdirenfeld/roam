// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

/** When to go, for everyone (23 Dec 2026): a new person's first look, the home country, and a weather search that saves nothing. */

const db = vi.hoisted(() => ({ country: null as string | null, city: null as unknown, place: null as unknown, reads: [] as string[], writes: [] as { table: string; kind: string; row?: unknown }[] }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => {
      const answer = () => ({ error: null, data: table === "users" ? { home_country: db.country, home_city: db.city } : table === "wishlist_destinations" ? [{ id: "w1", name: "Budapest", location: "Hungary", lat: 47.5, lng: 19, climate: null }] : [] });
      const b: Record<string, unknown> = {};
      for (const k of ["eq", "order", "single", "maybeSingle"]) b[k] = () => b;
      b.select = () => { db.reads.push(table); return b; };
      for (const kind of ["insert", "update", "delete"]) b[kind] = (row?: unknown) => { db.writes.push({ table, kind, row }); return b; };
      b.then = (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok);
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: async () => ({ id: "u1" }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/overlays/AppOverlays", () => ({ NewJourneyLink: ({ children }: { children: React.ReactNode }) => <a href="#new">{children}</a> }));
vi.mock("@/lib/wishlist/climate", () => ({ fetchClimate: vi.fn(async () => []), seedClimateCache: vi.fn() }));
vi.mock("@/lib/places/predictions", () => ({
  fetchPredictions: vi.fn(async () => [{ place_id: "g1", description: "Porto, Portugal" }]),
  fetchPlaceDetails: vi.fn(async () => db.place),
  resolvePlaceByName: vi.fn(async () => null),
  predMain: () => "Porto", predSecondary: () => "Portugal",
}));

import YearView from "./YearView";

const trips = [{ id: "t", title: "Tuscany", destination: "Tuscany, Italy", destination_lat: 43, destination_lng: 11, start_date: "2027-08-24", end_date: "2027-09-05", archived: false }];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const phone = () => within(screen.getByTestId("year-phone"));

beforeEach(() => { db.country = null; db.city = null; db.place = { name: "Porto", address: "Porto, Portugal", lat: 41.1, lng: -8.6 }; db.reads.length = 0; db.writes.length = 0; localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23) }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function open(household: { name: string; month: number; day: number; group: "family" }[] | null = null) {
  render(<YearView trips={trips} familyDates={household} userId="u1" />);
  await settle();
  const before = [...db.reads];
  fireEvent.click(screen.getByText("When to go"));
  await settle();
  return before;
}

describe("When to go", () => {
  it("folded, it reads nothing", async () => {
    expect(await open()).toEqual([]);
    expect(db.reads.sort()).toEqual(["travel_windows", "users", "wishlist_destinations"]);
  });

  it("on a computer it sits in the white box, under the phone's heading", async () => {
    await open();
    const title = screen.getByTestId("year-desk-title");
    expect(title.textContent).toBe("When to go");
    expect(title.className).toMatch(/text-\[17px\]/);
    expect(title.className).not.toMatch(/uppercase/);
    expect(title.closest("section")?.className).toMatch(/md:bg-white/);
  });

  it("a new person: asked their city, and no one's birthdays, PA days or school breaks", async () => {
    await open();
    expect(phone().getByText("Home city")).toBeTruthy();
    expect(phone().getByText("+ Add window")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/PA day|Winter break|Birthdays|School/);
  });

  it("choosing Toronto saves the city and country to their profile, and Ontario's long weekends fill in", async () => {
    db.place = { name: "Toronto", address: "", lat: 43.65, lng: -79.38, city: "Toronto", region: "Ontario", country: "Canada" };
    await open();
    fireEvent.click(phone().getByText("Home city"));
    const sheet = within(screen.getByRole("dialog", { name: "Home city" }));
    fireEvent.change(sheet.getByLabelText("Search a city"), { target: { value: "Toronto" } });
    fireEvent.click(await sheet.findByText("Porto")); // the lookup's one answer; its details are Toronto's
    await settle();
    expect(db.writes).toEqual([{ table: "users", kind: "update", row: { home_city: { name: "Toronto", region: "Ontario", country: "Canada", lat: 43.65, lng: -79.38 }, home_country: "Canada" } }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(phone().queryByText("Home city")).toBeNull();
    expect(phone().getByText("Family Day")).toBeTruthy();
    expect(phone().getByText("Victoria Day")).toBeTruthy();
    expect(phone().queryByText("Labour Day")).toBeNull(); // the Tuscany journey covers it
  });

  it("a country already in Profile gives its holidays, and the city is still asked for", async () => {
    db.country = "Canada";
    await open();
    expect(phone().getByText("Victoria Day")).toBeTruthy();
    expect(phone().queryByText("Family Day")).toBeNull();
    expect(phone().getByText("Home city")).toBeTruthy();
  });

  it("a city in a country we have no holidays for: not asked again, and nothing made up", async () => {
    db.country = "Portugal"; db.city = { name: "Porto", region: "", country: "Portugal", lat: 41.1, lng: -8.6 };
    await open();
    expect(phone().queryByText("Home city")).toBeNull();
    expect(phone().queryAllByText(/· \d+ days/)).toHaveLength(0);
  });

  it("the household keeps its birthdays and school dates, and is never asked", async () => {
    await open([{ name: "Pat", month: 2, day: 3, group: "family" }]);
    expect(phone().getByText("Winter break")).toBeTruthy();
    expect(screen.getByText("Pat")).toBeTruthy();
    expect(screen.queryByText("Home city")).toBeNull();
    expect(db.reads).not.toContain("users");
  });

  it("looking up a place's weather adds nothing to the wishlist, and nothing can be removed from it here", async () => {
    await open();
    fireEvent.click(phone().getByTitle("Change destination"));
    const sheet = within(screen.getByRole("dialog", { name: "Weather" }));
    expect(sheet.getByRole("button", { name: "Budapest" })).toBeTruthy();
    expect(sheet.queryByLabelText(/Remove/)).toBeNull();
    fireEvent.change(sheet.getByLabelText("Search a city or region"), { target: { value: "Porto" } });
    fireEvent.click(await sheet.findByText("Portugal"));
    await settle();
    expect(phone().getByTitle("Change destination").textContent).toContain("Porto");
    expect(db.writes).toEqual([]);
  });
});

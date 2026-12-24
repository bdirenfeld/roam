// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act, waitFor } from "@testing-library/react";
import type { Card, Day, Trip } from "@/types/database";

/** The map's one search, used the way a person uses it (23 Dec 2026). */
const { push, toast, save, del } = vi.hoisted(() => ({ push: vi.fn(), toast: vi.fn(), save: vi.fn(), del: vi.fn(async () => ({ queued: false, error: null })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("./saveHit", () => ({ saveHit: save }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedDelete: del }));

import MapSearch from "./MapSearch";
import { useState } from "react";

const trip = { id: "t", destination: "Lucca, Italy", destination_lat: 43.84, destination_lng: 10.5, start_date: "2027-08-24", end_date: "2027-08-26", party_size: 5, party_ages: [43, 40, 10] } as unknown as Trip;
const days = [24, 25, 26].map((n, i) => ({ id: "d" + i, date: "2027-08-" + n, day_number: i + 1 })) as unknown as Day[];
const card = (id: string, title: string, day: string | null, sub = "restaurant", gid = "g" + id) => ({ id, day_id: day, place_id: "p" + id, status: day ? "in_itinerary" : "interested", start_time: null, place: { title, type: sub === "hotel" ? "logistics" : "food", sub_type: sub, lat: 43.84, lng: 10.45, address: "Lucca", google_place_id: gid } }) as unknown as Card;
const cards = [card("v", "Villa Zambaldi", "d0", "hotel"), card("v2", "Villa Zambaldi", "d1", "hotel"), card("b", "Buca", "d1"), card("s", "Giulio", null)];
const hit = (id: string, name: string, over = {}) => ({ placeId: id, name, kind: "Restaurant", primary: "restaurant", types: ["restaurant"], lat: 43.845, lng: 10.5, address: "Via Roma, Lucca", rating: 4.5, reviews: 10, blurb: "A trattoria.", hours: null, periods: null, website: null, maps: null, facts: {}, ...over });

let hits: unknown[] = [], status = 200; const calls: { url: string; body: Record<string, unknown> | null }[] = [];
const setWidth = (w: number, h: number) => { const heard = listeners; window.matchMedia = ((q: string) => ({ get matches() { return q.split(", ").some((p) => size[0] <= Number(p.match(/max-width: (\d+)/)?.[1] ?? 1e9) && (!p.includes("landscape") || size[0] > size[1]) && (!p.includes("portrait") || size[1] >= size[0])); }, addEventListener: (_: string, f: () => void) => { listeners.add(f); }, removeEventListener: (_: string, f: () => void) => { listeners.delete(f); } })) as unknown as typeof window.matchMedia; size = [w, h]; act(() => { heard.forEach((f) => f()); }); };
let size = [360, 780]; const listeners = new Set<() => void>();
beforeEach(() => {
  hits = [hit("n1", "New One", { facts: { menuForChildren: true } }), hit("gb", "Buca"), hit("gs", "Giulio")]; status = 200; calls.length = 0; listeners.clear();
  [push, toast, save, del].forEach((f) => f.mockClear());
  save.mockImplementation(async () => card("made", "New One", null, "restaurant", "n1"));
  setWidth(360, 780);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("fetch", vi.fn(async (url: string, o?: { body?: string }) => { calls.push({ url, body: o?.body ? JSON.parse(o.body) : null }); return new Response(JSON.stringify(url === "/api/search" ? { key: "k", hits } : url.includes("autocomplete") ? { predictions: [{ place_id: "pp", description: "Pizzeria Uno, Pisa" }] } : {}), { status: url === "/api/search" ? status : 200 }); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const host = { onPickName: vi.fn(), onPickOwn: vi.fn(), onStays: vi.fn(), onPhase: vi.fn() };
function Host({ map = { current: null }, mb = { current: null }, ready = false }: { map?: { current: unknown }; mb?: { current: unknown }; ready?: boolean }) {
  const [cs, setCs] = useState(cards);
  return <MapSearch host="map" trip={trip} days={days} cards={cs} hadPlaces mapRef={map} mbRef={mb} ready={ready} className="" {...host}
    onSaved={(c) => setCs((p) => [...p, c])} onRemoved={(id) => setCs((p) => p.filter((c) => c.id !== id))} />;
}
const box = () => screen.getByPlaceholderText(/^Search places/) as HTMLInputElement;
const tapBox = () => act(async () => { fireEvent.click(box()); });
const search = async (q: string) => { await tapBox(); await act(async () => { fireEvent.change(box(), { target: { value: q } }); }); await act(async () => { fireEvent.submit(box().closest("form")!); }); };
const rows = () => screen.queryAllByTestId("search-row");

describe("the map's search", () => {
  it("tapping the box opens nothing: no ideas, no buttons (vetoed twice, 23 Dec 2026); typing drops the list", async () => {
    render(<Host />);
    await tapBox();
    expect(screen.queryByTestId("search-list")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    await act(async () => { fireEvent.change(box(), { target: { value: "giu" } }); });
    expect(screen.getByTestId("search-list")).toBeTruthy();
    await act(async () => { fireEvent.pointerDown(screen.getByTestId("search-list")); });
    expect(screen.queryByTestId("search-list")).toBeTruthy();
    // A tap on the map puts it away.
    await act(async () => { fireEvent.pointerDown(document.body); });
    expect(screen.queryByTestId("search-list")).toBeNull();
    expect(box().value).toBe("");
  });
  it("searches round where they sleep, on the day they name", async () => {
    render(<Host />);
    await search("dinner on Wed 25 Aug");
    expect(calls.find((c) => c.url === "/api/search")!.body).toMatchObject({ q: "dinner", lat: 43.84, lng: 10.45 });
    expect(rows()).toHaveLength(3);
    expect(box().value).toBe("dinner on Wed 25 Aug");
  });
  it("things to do, and what's on, are answered by travellers and tickets", async () => {
    render(<Host />);
    await search("things to do");
    expect(calls.filter((c) => c.url === "/api/find").map((c) => c.body!.subType)).toEqual(["self_directed", "self_directed"]);
    await search("concerts");
    expect(calls.filter((c) => c.url === "/api/find").at(-1)!.body!.subType).toBe("event");
  });
  it("a day trip looks for the region's sights, away from the villa", async () => {
    hits = [hit("near", "Round The Corner"), hit("a", "Siena", { lat: 43.32 }), hit("b", "Pisa", { lat: 43.72 }), hit("c", "Volterra", { lat: 43.4 })];
    render(<Host />);
    await search("best day trip from the villa");
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows().map((r) => r.textContent).join()).not.toContain("Round The Corner");
    expect(calls.find((c) => c.url === "/api/search")!.body).toMatchObject({ radius: 50000, q: expect.stringMatching(/Lucca/) });
  });
  it("says what they already have: the day it is on, or a tick", async () => {
    render(<Host />);
    await search("trattoria");
    const text = (n: string) => rows().find((r) => r.textContent!.includes(n))!;
    expect(text("Buca").textContent).toContain("Wed 25");
    expect(text("Giulio").querySelector('[aria-pressed="true"]')).toBeTruthy();
    expect(text("New One").textContent).toContain("Kids’ menu");
    expect(text("New One").textContent).toContain("from the villa");
  });
  it("+ saves, a second tap undoes, and one saved before is never lost to a tap", async () => {
    render(<Host />);
    await search("trattoria");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save New One" })); });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "New One is saved" })); });
    expect(del).toHaveBeenCalledWith("cards", { id: "made" });
    expect(screen.getByRole("button", { name: "Save New One" })).toBeTruthy();
    del.mockClear();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Giulio is saved" })); });
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Giulio" })).toBeTruthy();
  });
  it("a save that fails puts the + back and says so", async () => {
    save.mockRejectedValueOnce(new Error("no"));
    render(<Host />);
    await search("trattoria");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save New One" })); });
    expect(screen.getByRole("button", { name: "Save New One" })).toBeTruthy();
    expect(toast.mock.calls.at(-1)![0].message).toMatch(/^Couldn’t save it/);
  });
  it("a place opens, survives the phone being turned, and Escape steps back one at a time", async () => {
    render(<Host />);
    await search("trattoria");
    await act(async () => { fireEvent.click(rows()[0].querySelector("button")!); });
    // The first tap shows which pin it is; the list stays (23 Dec 2026).
    expect(screen.queryByRole("region")).toBeNull();
    expect(rows()).toHaveLength(3);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Details ›" })); });
    expect(screen.getByRole("link", { name: "Directions ↗" }).getAttribute("href")).toContain("43.845,10.5");
    setWidth(780 - 65, 338);
    expect(screen.getByRole("region", { name: "New One" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Search results" }).style.width).toBe("46%");
    // An iPad: on its side a panel, upright a big phone.
    setWidth(1180, 820);
    expect(screen.getByRole("dialog", { name: "Search results" }).style.width).toBe("400px");
    setWidth(820, 1180);
    expect(screen.getByRole("dialog", { name: "Search results" }).style.height).toBe("auto");
    expect(screen.getByRole("region", { name: "New One" })).toBeTruthy();
    const esc = () => act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    await esc();
    expect(rows()).toHaveLength(3);
    await esc();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box().value).toBe("");
  });
  it("a swipe down goes back one step: details, list, map (23 Dec 2026)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Host />);
    await search("trattoria");
    const swipe = (el: Element, from: number, to: number) => act(async () => { fireEvent.touchStart(el, { touches: [{ clientY: from }] }); fireEvent.touchMove(el, { touches: [{ clientY: to }] }); fireEvent.touchEnd(el, { changedTouches: [{ clientY: to }] }); vi.advanceTimersByTime(300); });
    const list = () => screen.getByTestId("search-scroll");
    await act(async () => { fireEvent.click(rows()[0].querySelector("button")!); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Details ›" })); });
    await swipe(screen.getByRole("region", { name: "New One" }), 300, 420);
    expect(screen.queryByRole("region")).toBeNull();
    expect(rows()).toHaveLength(3);
    // A small pull, or a pull in the middle of the list, is only scrolling.
    await swipe(list(), 300, 330);
    list().scrollTop = 200;
    await swipe(list(), 300, 500);
    expect(rows()).toHaveLength(3);
    list().scrollTop = 0;
    await swipe(list(), 300, 420);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box().value).toBe("");
    vi.useRealTimers();
  });
  it("the ✕ over results closes them; while typing it only clears", async () => {
    render(<Host />);
    await search("trattoria");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Clear search" })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    await tapBox();
    await act(async () => { fireEvent.change(box(), { target: { value: "giu" } }); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Clear search" })); });
    expect(box().value).toBe("");
    expect(document.activeElement).toBe(box());
  });
  it("typing finds their own places first, then offers the search, then places by name", async () => {
    render(<Host />);
    await tapBox();
    await act(async () => { fireEvent.change(box(), { target: { value: "giu" } }); });
    expect(screen.getByTestId("search-own").textContent).toBe("GiulioSaved");
    await waitFor(() => expect(screen.getByTestId("search-name")).toBeTruthy());
    expect(calls.find((c) => c.url.includes("autocomplete"))!.url).toContain("names=1");
    await act(async () => { fireEvent.click(screen.getByTestId("search-name")); });
    expect(host.onPickName).toHaveBeenCalledWith("pp", expect.any(String));
  });
  it("a hotel for the trip is Where to stay's question; a hotel with a pool is a search with it on top", async () => {
    render(<Host />);
    await search("find me a hotel that makes the most sense given my trip");
    expect(host.onStays).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.url === "/api/search")).toBe(false);
    await search("hotel with a pool");
    await act(async () => { fireEvent.click(screen.getByTestId("search-stays")); });
    expect(host.onStays).toHaveBeenCalledTimes(2);
  });
  it("searched before the map has loaded: the pins land and the map goes to them once it has", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const map = { current: null as unknown }, mb = { current: null as unknown }, drawn: unknown[] = [], easeTo = vi.fn();
    const r = render(<Host map={map} mb={mb} />);
    await search("trattoria");
    expect(rows()).toHaveLength(3);
    const el = document.createElement("div");
    map.current = { getContainer: () => el, getCenter: () => ({ lng: 0, lat: 0 }), getZoom: () => 5, on: vi.fn(), off: vi.fn(), project: () => ({ x: 0, y: 0 }), resize: vi.fn(), cameraForBounds: () => ({ zoom: 13 }), easeTo };
    class Marker { setLngLat(p: unknown) { drawn.push(p); return this; } addTo() { return this; } remove() {} }
    class LngLatBounds { extend() { return this; } getCenter() { return [10.5, 43.8]; } }
    mb.current = { Marker, LngLatBounds };
    r.rerender(<Host map={map} mb={mb} ready />);
    await act(async () => { vi.advanceTimersByTime(200); });
    // Three results and the villa.
    expect(drawn).toHaveLength(4);
    expect(easeTo).toHaveBeenCalledTimes(1);
    expect(easeTo.mock.calls[0][0]).toMatchObject({ center: [10.5, 43.8], zoom: 13 });
    expect(el.getAttribute("data-search")).toBe("sheet");
    vi.useRealTimers();
  });
  it("every event has a link, in the list and in its details", async () => {
    const ev = { name: "Piazza Napoleone", address: "Lucca", lat: 43.84, lng: 10.5, rating: 4.5, reviews: 1, why: "Sat 28 Aug.", from: "travellers", kids: true, types: [] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url === "/api/find" ? { results: [{ ...ev, placeId: "e1", title: "Summer Festival", source: { name: "luccasummer.com", url: "https://luccasummer.com" } }, { ...ev, placeId: "e2", name: "Villa Reale", lat: 43.9, title: "Night Market", source: null }] } : {}))));
    render(<Host />);
    await search("festivals");
    const tap = (i: number) => act(async () => { fireEvent.click(rows()[i].querySelector("button")!); });
    await tap(0);
    expect(screen.getByRole("link", { name: /luccasummer/ }).getAttribute("href")).toBe("https://luccasummer.com");
    await tap(1);
    expect(screen.getByRole("link", { name: /Look it up/ }).getAttribute("href")).toMatch(/google\.com\/search\?q=Night%20Market/);
    await tap(1);
    expect(screen.getByRole("region", { name: "Night Market" }).querySelector('a[href*="google.com/search"]')).toBeTruthy();
  });
  it("on the week's map it stays inside, whatever the width, and the ✕ closes it", async () => {
    let size2: () => void = () => {}; let width = 1200;
    vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { size2 = f; } observe() { size2(); } disconnect() {} });
    const el = document.createElement("div"); Object.defineProperty(el, "clientWidth", { get: () => width });
    const map = { current: { getContainer: () => el, getCenter: () => ({ lng: 0, lat: 0 }), getZoom: () => 5, on: vi.fn(), off: vi.fn() } };
    const seen: string[] = [];
    render(<MapSearch host="week" trip={trip} days={days} cards={cards} hadPlaces mapRef={map} mbRef={{ current: null }} ready className="" {...host} onPhase={(p) => seen.push(p)} onSaved={() => {}} onRemoved={() => {}} />);
    await search("trattoria");
    const dialog = () => screen.getByRole("dialog", { name: "Search results" });
    expect(dialog().style.left).toBe("12px");
    await act(async () => { width = 500; size2(); });
    // Under the map, inside it: never hung off its side.
    expect(dialog().style.bottom).toBe("0px");
    expect(dialog().style.right).toBe("0px");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Clear search" })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(seen.at(-1)).toBe("idle");
  });
  it("never leaves an empty list unexplained", async () => {
    render(<Host />);
    hits = [];
    await search("asdkjh");
    expect(screen.getByText("Nothing found. Try other words.")).toBeTruthy();
    status = 502;
    await search("sushi");
    expect(screen.getByText("Couldn’t search just now. Try again.")).toBeTruthy();
    // And trying again is a tap.
    status = 200; hits = [hit("n1", "New One")];
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Try again/ })); });
    expect(rows()).toHaveLength(1);
    hits = [];
    status = 429;
    await search("ramen");
    expect(screen.getByText("Search is resting until tomorrow.")).toBeTruthy();
  });
});

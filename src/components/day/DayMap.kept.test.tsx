// @vitest-environment jsdom
// Brennan, 21 Dec 2026: the map hiccups on a day change. Each day built its
// own map, so the box went blank. One map now serves every day.
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Card } from "@/types/database";
import DayMap from "./DayMap";
import { takeParked } from "@/lib/map/keptMap";

const { made, mb } = vi.hoisted(() => {
const made: FakeMap[] = [];
class FakeMap {
  live = 0; moves = 0; gone = false; el: HTMLElement;
  constructor(o: { container: HTMLElement }) { this.el = o.container; made.push(this); }
  on(e: string, f: () => void) { if (e === "load") queueMicrotask(f); }
  off() {} addControl() {} resize() {} triggerRepaint() {} setFog() {}
  areTilesLoaded() { return true; }
  getCanvas() { return document.createElement("canvas"); }
  getContainer() { return this.el; }
  project() { return { x: Math.random() * 1e6, y: 0 }; }
  fitBounds() { this.moves++; } jumpTo() { this.moves++; }
  remove() { this.gone = true; }
}
class Marker {
  map?: FakeMap; el: HTMLElement;
  constructor(o: { element: HTMLElement }) { this.el = o.element; }
  setLngLat() { return this; } getElement() { return this.el; }
  addTo(m: FakeMap) { this.map = m; m.live++; return this; }
  remove() { this.map!.live--; }
}
class LngLatBounds { extend() { return this; } }
class AttributionControl {}
return { made, mb: { Map: FakeMap, Marker, LngLatBounds, AttributionControl } };
});
vi.mock("mapbox-gl", () => ({ default: mb }));
vi.mock("@phosphor-icons/react", () => ({ MapTrifold: () => null }));

const card = (id: string, lat: number, start = "09:00:00") =>
  ({ id, status: "in_itinerary", start_time: start, end_time: null, details: null, place: { id: "p" + id, title: id, type: "activity", sub_type: "museum", lat, lng: 12 } }) as unknown as Card;
const props = { centerLat: 41, centerLng: 12 };
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => {
  made.length = 0;
  vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "t");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  Object.defineProperty(document, "fonts", { configurable: true, value: { check: () => true, load: async () => [] } });
});
afterEach(() => { cleanup(); takeParked(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("the next day keeps the map, with its own pins and frame, and the box is never empty", async () => {
  const day1 = [card("a", 41.1), card("b", 41.2)], day2 = [card("c", 41.3), card("d", 41.4), card("e", 41.5)];
  const r = render(<DayMap key="1" cards={day1} {...props} />);
  await waitFor(() => expect(made[0]?.live).toBe(2));
  const moves = made[0].moves;

  r.rerender(<DayMap key="2" cards={day2} {...props} />);
  expect(r.container.contains(made[0].el)).toBe(true);
  expect(made[0].live).toBe(3);
  expect(made[0].moves).toBe(moves + 1);
  await settle();
  expect(made).toHaveLength(1);
  expect(made[0].gone).toBe(false);
});

it("a new time on the same day does not touch the map", async () => {
  const r = render(<DayMap key="1" cards={[card("a", 41.1), card("b", 41.2)]} {...props} />);
  await waitFor(() => expect(made[made.length - 1]?.live).toBe(2));
  const moves = made[made.length - 1].moves, n = made.length;
  r.rerender(<DayMap key="1" cards={[card("a", 41.1, "10:00:00"), card("b", 41.2)]} {...props} />);
  await settle();
  expect(made).toHaveLength(n);
  expect(made[n - 1].moves).toBe(moves);
});

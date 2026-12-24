// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import type { Card, Day, Trip } from "@/types/database";

/**
 * The search on the plan board (23 Dec 2026). The map panel beside the week is
 * `hidden lg:block`, so a search opened there below lg did nothing (6 Oct 2026,
 * taps audit). Below lg a new journey's "Find places" goes to the full map instead.
 */
const seen = vi.hoisted(() => ({ props: {} as Record<string, unknown>, open: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: seen.push }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("mapbox-gl", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inert: any = new Proxy(function () {}, {
    get: (t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : k in t ? (t as unknown as Record<string | symbol, unknown>)[k] : inert),
    apply: () => inert,
    construct: () => inert,
  });
  return { default: inert };
});
vi.mock("mapbox-gl/dist/mapbox-gl.css", () => ({}));
vi.mock("@phosphor-icons/react", () => ({ Funnel: () => null, Heart: () => null }));
vi.mock("@/hooks/useWarmFind", () => ({ useWarmFind: () => undefined }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/map/MapPinPopup", () => ({ default: () => null }));
vi.mock("@/components/map/search/MapSearch", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  // eslint-disable-next-line react/display-name
  return { default: forwardRef((p: Record<string, unknown>, ref) => { useImperativeHandle(ref, () => ({ open: seen.open, back: () => {} })); seen.props = p; return null; }) };
});
vi.mock("@/components/map/AddToTripSheet", () => ({ default: () => null }));
vi.mock("@/components/map/WhereToStaySheet", () => ({ default: () => null }));
vi.mock("@/components/map/MapSidebar", () => ({ GROUPS: [] }));

import WeekMap from "./WeekMap";

const trip = { id: "t1", title: "Test", destination: "Romania", destination_lat: 45.9, destination_lng: 24.9, start_date: "2026-10-05", end_date: "2026-10-07" } as unknown as Trip;
const days = [1, 2, 3].map((n) => ({ id: `d${n}`, trip_id: "t1", day_number: n, date: `2026-10-0${4 + n}` })) as unknown as Day[];

function setWidth(lg: boolean) {
  window.matchMedia = ((q: string) => ({ matches: q.includes("1024") ? lg : false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
}

const props = {
  trip, days, cards: [] as Card[], hoveredId: null, activeDayId: null,
  onHover: () => {}, onCardUpdate: () => {}, onCardCreated: () => {}, onCardDelete: () => {}, onDraftCreated: () => {},
};

beforeEach(() => { seen.open.mockClear(); seen.push.mockClear(); });
afterEach(cleanup);

const ask = () => act(() => { window.dispatchEvent(new Event("roam:open-find")); });

describe("the search on the plan board", () => {
  it("below lg, Find places goes to the full map, where the search can be seen", () => {
    setWidth(false);
    render(<WeekMap {...props} />);
    ask();
    expect(seen.open).not.toHaveBeenCalled();
    expect(seen.push).toHaveBeenCalledWith("/trips/t1/map?find=1");
  });
  it("from lg, or with the map widened, it opens here", () => {
    setWidth(true);
    const r = render(<WeekMap {...props} />);
    ask();
    expect(seen.open).toHaveBeenCalledTimes(1);
    r.unmount();
    setWidth(false);
    render(<WeekMap {...props} wide />);
    ask();
    expect(seen.open).toHaveBeenCalledTimes(2);
    expect(seen.props.wide).toBe(true);
  });
  it("no Find places button, and Start here is told while the search is open", () => {
    setWidth(true);
    render(<WeekMap {...props} />);
    expect(screen.queryByRole("button", { name: "Find places" })).toBeNull();
    const heard: boolean[] = [];
    const on = (e: Event) => heard.push((e as CustomEvent<boolean>).detail);
    window.addEventListener("roam:find-open", on);
    act(() => { (seen.props.onPhase as (p: string) => void)("typing"); });
    act(() => { (seen.props.onPhase as (p: string) => void)("idle"); });
    window.removeEventListener("roam:find-open", on);
    expect(heard).toEqual([true, false]);
  });
  it("a hotel question goes to Where to stay", () => {
    setWidth(true);
    render(<WeekMap {...props} />);
    act(() => { (seen.props.onStays as () => void)(); });
    expect(seen.push).toHaveBeenCalledWith("/trips/t1?stays=1");
  });
});

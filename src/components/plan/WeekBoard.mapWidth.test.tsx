// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import type { DayWithCards, Trip } from "@/types/database";

// 30 Nov 2026: the landing demo opened its map 900px wide because the demo shares the app's
// origin and read the width Brennan had dragged in his own week. The demo opens narrow and
// neither reads nor writes that remembered width.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/useCardNotes", () => ({ useCardNotes: () => {}, withNotes: (c: unknown) => c, warmNotes: () => {} }));
vi.mock("@/components/day/EntryLine", () => ({ default: () => null }));
vi.mock("./WeekMap", () => ({ default: () => null }));
vi.mock("./DocumentsSheet", () => ({ default: () => null }));
vi.mock("@/components/cards/CardBottomSheet", () => ({ default: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedUpdate: vi.fn(), queuedInsert: vi.fn(), queuedDelete: vi.fn() }));
vi.mock("@/components/trip/useBookingUpload", () => ({ useBookingUpload: () => ({ pick: vi.fn(), reading: false, element: null }) }));

import WeekBoard from "./WeekBoard";

const days = [{ id: "d1", trip_id: "t", day_number: 1, date: "2027-06-03", theme: null, cards: [] }] as unknown as DayWithCards[];
const trip = { id: "t", title: "Paris", destination: "Paris, France", start_date: "2027-06-03", end_date: "2027-06-03" } as unknown as Trip;
const mapPanelWidth = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>("div[style]")).find((d) => d.className.includes("flex-shrink-0 h-full"))?.style.width;

afterEach(() => { cleanup(); localStorage.clear(); });

it("keeps the remembered map width in the app, and ignores it in the demo", () => {
  localStorage.setItem("roam.week.mapWidth", "900");
  const app = render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
  expect(mapPanelWidth(app.container)).toBe("900px");
  cleanup();
  const demo = render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} defaultMapWidth={300} rememberMapWidth={false} />);
  expect(mapPanelWidth(demo.container)).toBe("300px");
});

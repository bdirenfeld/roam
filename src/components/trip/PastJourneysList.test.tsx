// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, within } from "@testing-library/react";

/**
 * Past journeys on the phone read as memories, not clutter (7 Oct 2026,
 * delight audit). Each row: a 36px round cover, the title in ink, the month
 * and year, and no bin — delete lives in the journey's Settings.
 */

vi.mock("@/lib/tripArchive", () => ({ setTripArchived: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/deleteJourney", () => ({ deleteJourney: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

import PastJourneysList from "./PastJourneysList";
import type { Trip } from "@/types/database";

const past = {
  id: "cr", title: "Costa Rica", destination: "Costa Rica", start_date: "2026-03-04", end_date: "2026-04-02",
  cover_image_url: "https://example.com/cr.jpg", archived: false,
} as unknown as Trip;
const archived = {
  id: "mtl", title: "Montreal Winter Weekend", destination: "Montreal", start_date: "2025-12-27", end_date: "2025-12-30",
  cover_image_url: null, archived: true,
} as unknown as Trip;

function phone(container: HTMLElement) {
  return container.querySelector('[class~="md:hidden"]') as HTMLElement;
}

describe("Past journeys, phone rows", () => {
  it("shows the cover in a 40px square with soft corners, the title in ink and the start month + year", () => {
    const { container } = render(<PastJourneysList trips={[past]} hrefByTrip={{ cr: "/trips/cr/plan" }} />);
    const row = within(phone(container));
    const img = row.getByRole("img", { name: "Costa Rica" });
    expect(img.getAttribute("src")).toBe("https://example.com/cr.jpg");
    expect(img.className).toMatch(/w-10/);
    expect(img.className).toMatch(/h-10/);
    expect(img.className).toMatch(/rounded-\[10px\]/);
    const title = row.getByText("Costa Rica", { selector: "p" });
    expect(title.style.color).toBe("rgb(26, 26, 46)");
    expect(row.getByText("Mar 2026")).toBeTruthy();
    // The whole row still opens the journey.
    expect(img.closest("a")?.getAttribute("href")).toBe("/trips/cr/plan");
  });

  it("has no bin on a past row", () => {
    const { container } = render(<PastJourneysList trips={[past]} hrefByTrip={{}} />);
    expect(within(phone(container)).queryByLabelText(/Delete/)).toBeNull();
  });

  it("an archived row keeps Restore, loses the bin, and falls back to a quiet square", () => {
    const { container } = render(<PastJourneysList trips={[archived]} hrefByTrip={{}} />);
    const row = within(phone(container));
    expect(row.getByLabelText("Restore Montreal Winter Weekend")).toBeTruthy();
    expect(row.queryByLabelText(/Delete/)).toBeNull();
    expect(row.getByText("Dec 2025")).toBeTruthy();
    expect(phone(container).querySelector("[data-cover]")?.className).toMatch(/rounded-\[10px\]/);
  });
});

function desk(container: HTMLElement) {
  return container.querySelector('[class~="md:block"]') as HTMLElement;
}

/** The computer's rows sit in the phone's white box, with the year above it (27 Dec 2026, mock approved). */
describe("Past journeys, computer rows", () => {
  it("one year: a white box with the year above it, and the phone still has no year line", () => {
    const { container } = render(<PastJourneysList trips={[past]} hrefByTrip={{ cr: "/trips/cr/plan" }} />);
    const d = within(desk(container));
    expect(d.getAllByTestId("past-year-desk").map((y) => y.textContent)).toEqual(["2026"]);
    const box = d.getByTestId("past-box-desk");
    expect(box.className).toMatch(/rounded-2xl/);
    expect(box.className).toMatch(/bg-white/);
    expect(box.className).not.toMatch(/overflow-hidden/); // the row's menu opens over the edge
    expect(within(box).getByText("Costa Rica").closest("a")?.getAttribute("href")).toBe("/trips/cr/plan");
    expect(within(phone(container)).queryByText("2026")).toBeNull();
  });

  it("two years: a box each, in the order they came", () => {
    const { container } = render(<PastJourneysList trips={[past, archived]} hrefByTrip={{}} />);
    const d = within(desk(container));
    expect(d.getAllByTestId("past-year-desk").map((y) => y.textContent)).toEqual(["2026", "2025"]);
    const boxes = d.getAllByTestId("past-box-desk");
    expect(boxes).toHaveLength(2);
    expect(within(boxes[0]).getByText("Costa Rica")).toBeTruthy();
    expect(within(boxes[1]).getByText("Montreal Winter Weekend")).toBeTruthy();
  });

  it("the dates are in plain words, not capitals", () => {
    const { container } = render(<PastJourneysList trips={[past]} hrefByTrip={{}} />);
    const date = within(desk(container)).getByText(/^Mar 4/);
    expect(date.style.textTransform).toBe("");
    expect(date.style.letterSpacing).toBe("");
  });
});

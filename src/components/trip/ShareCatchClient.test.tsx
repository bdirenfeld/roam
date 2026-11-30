// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

/**
 * The share screen, rendered. Agreed 26 Sep 2026: a share lands on a
 * journey's map in one tap when a journey is near the place, asks only when
 * none is, and Undo brings the choice back. Coordinates are real (BABAE and
 * Tuscany from the live database; Santorini is near nothing he has planned).
 */

const replace = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push }) }));

const toast = vi.fn();
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast, dismiss: vi.fn() }) }));

const PLACES = {
  babae: { placeId: "g-babae", name: "BABAE", address: "Via Santo Spirito, 21r, Firenze", lat: 43.7688, lng: 11.2474, types: ["bar"], city: "Florence" },
  oia: { placeId: "g-oia", name: "Oia", address: "Oia, Greece", lat: 36.4618, lng: 25.3753, types: ["locality"], city: "Oia" },
};
vi.mock("@/lib/places/predictions", () => ({
  fetchPredictions: vi.fn(async (q: string) =>
    q.startsWith("bab")
      ? [{ place_id: "g-babae", description: "BABAE", structured_formatting: { main_text: "BABAE", secondary_text: "Florence" } }]
      : [{ place_id: "g-oia", description: "Oia", structured_formatting: { main_text: "Oia", secondary_text: "Greece" } }],
  ),
  fetchPlaceDetails: vi.fn(async (id: string) => (id === "g-babae" ? PLACES.babae : PLACES.oia)),
  predMain: (p: { structured_formatting: { main_text: string } }) => p.structured_formatting.main_text,
  predSecondary: (p: { structured_formatting: { secondary_text: string } }) => p.structured_formatting.secondary_text,
}));

const pin = vi.fn();
vi.mock("@/lib/wishlist/pinToJourney", () => ({ pinPlaceToJourney: (...a: unknown[]) => pin(...a) }));
vi.mock("@/lib/wishlist/climate", () => ({
  fetchClimate: vi.fn(async () => null),
  compactAddress: (a: string) => a,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "u1" } }, error: null }) },
    from: () => ({ delete: () => ({ eq: async () => ({}) }) }),
  }),
}));

import ShareCatchClient from "./ShareCatchClient";
import type { ShareJourney } from "@/lib/share/journeys";

const journeys: ShareJourney[] = [
  { id: "tus", title: "Tuscany", archived: false, points: [[43.5671, 10.9807], [43.7699, 11.2601]], start_date: "2027-08-24", end_date: "2027-09-05" },
  { id: "ps", title: "Palm Springs", archived: true, points: [[33.8303, -116.5453]], start_date: "2027-01-10", end_date: "2027-01-14" },
];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ suggestion: null }) })));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function typeAndPick(q: string, row: string) {
  fireEvent.change(screen.getByLabelText("Which place is this?"), { target: { value: q } });
  fireEvent.click(await screen.findByText(row));
}

describe("ShareCatchClient", () => {
  it("always asks which journey (30 Nov 2026); one tap on it pins it and opens its map with Undo", async () => {
    pin.mockResolvedValue({ ok: true, duplicate: false, placeName: "BABAE", cardId: "card-1" });
    render(<ShareCatchClient link="https://vt.tiktok.com/x/" caption={null} journeys={journeys} into={null} choose={null} />);
    await typeAndPick("babae", "BABAE");
    await screen.findByRole("heading", { name: "BABAE" });
    expect(pin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Tuscany"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/tus/map?pin=card-1"));
    expect(pin.mock.calls[0]![2]).toBe("tus");
    expect(pin.mock.calls[0]![4]).toBe("https://vt.tiktok.com/x/"); // the TikTok rides on the pin
    const t = toast.mock.calls[0]![0];
    expect(t.message).toBe("BABAE · Tuscany");
    expect(typeof t.undo).toBe("function");
    // Undo sends you back to choose, with the place already known.
    await t.undo();
    expect(push.mock.calls[0]![0]).toContain("choose=g-babae");
  });

  it("says so, without an Undo, when the place is already on the journey", async () => {
    pin.mockResolvedValue({ ok: true, duplicate: true, placeName: "BABAE", cardId: "old" });
    render(<ShareCatchClient link={null} caption={null} journeys={journeys} into={null} choose={null} />);
    await typeAndPick("babae", "BABAE");
    fireEvent.click(await screen.findByText("Tuscany"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/tus/map?pin=old"));
    expect(toast.mock.calls[0]![0]).toEqual({ message: "Already on Tuscany" });
  });

  it("the list is the nearby journeys with their dates and a new trip for the town; nothing far away, no Wishlist", async () => {
    render(<ShareCatchClient link={null} caption={null} journeys={journeys} into={null} choose={null} />);
    await typeAndPick("babae", "BABAE");
    await screen.findByRole("heading", { name: "BABAE" });
    expect(screen.getAllByTestId("share-journey").map((b) => b.textContent)).toEqual(["TuscanyAug 24 – Sep 5, 2027"]);
    expect(screen.getByTestId("share-new-trip").textContent).toContain("Start a new trip · Florence");
    expect(screen.queryByText("Palm Springs")).toBeNull();
    expect(screen.queryByText("Wishlist")).toBeNull();
    expect(screen.getByRole("button", { name: "A different place" })).toBeTruthy();
  });

  it("with nothing nearby, only a new trip; it opens Plan a journey with the town, and comes back to pin it", async () => {
    render(<ShareCatchClient link={null} caption={null} journeys={journeys} into={null} choose={null} />);
    await typeAndPick("oia", "Oia");
    await screen.findByRole("heading", { name: "Oia" });
    expect(screen.queryAllByTestId("share-journey")).toHaveLength(0);
    fireEvent.click(screen.getByTestId("share-new-trip"));
    const href = push.mock.calls[0]![0] as string;
    const q = new URLSearchParams(href.split("?")[1]);
    expect(href.startsWith("/trips/new?")).toBe(true);
    expect(q.get("destName")).toBe("Oia");
    expect(q.get("then")).toContain("choose=g-oia");
    expect(pin).not.toHaveBeenCalled();
  });

  it("back from the new journey (into=), the place is pinned on it straight away", async () => {
    pin.mockResolvedValue({ ok: true, duplicate: false, placeName: "Oia", cardId: "card-7" });
    const made: ShareJourney = { id: "new-1", title: "Oia", archived: false, points: [[36.46, 25.37]], start_date: "2028-06-01", end_date: "2028-06-05" };
    render(<ShareCatchClient link={null} caption={null} journeys={[...journeys, made]} into="new-1" choose="g-oia" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/new-1/map?pin=card-7"));
    expect(pin.mock.calls[0]![2]).toBe("new-1");
  });

  it("opens straight on the list when Undo sent you back", async () => {
    render(<ShareCatchClient link={null} caption={null} journeys={journeys} into={null} choose="g-babae" />);
    await screen.findByRole("heading", { name: "BABAE" });
    expect(screen.getByText("Tuscany")).toBeTruthy();
    expect(pin).not.toHaveBeenCalled();
  });

  it("shows the place read from the TikTok caption as the first row, before any typing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ suggestion: { placeId: "g-babae", name: "BABAE", address: "Via Santo Spirito, 21r, Firenze" } }),
    })));
    render(<ShareCatchClient link="https://vt.tiktok.com/ZSqJ1G8RJ/" caption={null} journeys={journeys} into={null} choose={null} />);
    expect(await screen.findByText("BABAE")).toBeTruthy();
  });

  it("a place shared from Google Maps is the first row; tap it, then its journey (7 Oct 2026)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ suggestion: { placeId: "g-babae", name: "BABAE", address: "Via Santo Spirito, 21r, Firenze" } }),
    })));
    pin.mockResolvedValue({ ok: true, duplicate: false, placeName: "BABAE", cardId: "card-9" });
    render(
      <ShareCatchClient
        link="https://maps.app.goo.gl/AbC123xyz"
        caption={"BABAE\nVia Santo Spirito, 21r, Firenze"}
        journeys={journeys}
        into={null}
        choose={null}
      />,
    );
    fireEvent.click(await screen.findByText("BABAE"));
    fireEvent.click(await screen.findByText("Tuscany"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/tus/map?pin=card-9"));
    const urls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]);
    const ask = urls.find((u) => u.startsWith("/api/share/suggest"))!;
    const q = new URLSearchParams(ask.split("?")[1]);
    expect(q.get("url")).toBe("https://maps.app.goo.gl/AbC123xyz");
    expect(q.get("text")).toBe("BABAE\nVia Santo Spirito, 21r, Firenze");
    // No video preview to fetch, and the raw link is nowhere on the screen.
    expect(urls.some((u) => u.startsWith("/api/share/preview"))).toBe(false);
    expect(screen.queryByText(/maps\.app\.goo\.gl/)).toBeNull();
  });

  it("does not ask for a place guess on an Instagram link, only its preview", async () => {
    render(<ShareCatchClient link="https://www.instagram.com/reel/abc/" caption={null} journeys={journeys} into={null} choose={null} />);
    await new Promise((r) => setTimeout(r, 20));
    const urls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]);
    expect(urls.some((u) => u.startsWith("/api/share/suggest"))).toBe(false);
    expect(urls.some((u) => u.startsWith("/api/share/preview"))).toBe(true);
  });

  it("shows the shared video above the question, and shrinks it once you type", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => ({
      ok: true,
      json: async () =>
        u.startsWith("/api/share/preview")
          ? { preview: { provider: "tiktok", embedUrl: "https://www.tiktok.com/embed/v2/1", poster: "https://p/1.jpg", caption: "Florence hole in the wall 🍹 Babae Firenze📍", author: "florencefinds" } }
          : { suggestion: null },
    })));
    render(<ShareCatchClient link="https://vt.tiktok.com/ZSqJ1G8RJ/" caption={null} journeys={journeys} into={null} choose={null} />);
    expect(await screen.findByLabelText("Play the TikTok video")).toBeTruthy();
    expect(screen.getByText(/Babae Firenze/)).toBeTruthy();
    expect(screen.getByText("TikTok · @florencefinds")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Which place is this?" })).toBeTruthy();
    // Nothing grabs the keyboard on arrival — you see the video first.
    expect(document.activeElement).not.toBe(screen.getByLabelText("Which place is this?"));
    // Tap play: the player replaces the poster.
    fireEvent.click(screen.getByLabelText("Play the TikTok video"));
    expect(screen.getByTitle("TikTok video").getAttribute("src")).toBe("https://www.tiktok.com/embed/v2/1");
    // Start typing: the big player goes, the caption stays in a small tile.
    fireEvent.focus(screen.getByLabelText("Which place is this?"));
    expect(screen.queryByTitle("TikTok video")).toBeNull();
    expect(screen.queryByLabelText("Play the TikTok video")).toBeNull();
    expect(screen.getByText(/Babae Firenze/)).toBeTruthy();
  });
});

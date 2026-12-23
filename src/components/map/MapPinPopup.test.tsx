// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

/**
 * Removing a pin from the map card. Brennan could not find a way to on his
 * phone (26 Sep 2026): "remove from map" only appeared after tapping "more".
 * It became a bin beside the close; on 6 Oct 2026 (designer audit) the bin
 * left the ✕'s corner and became a quiet "Remove from map" link at the bottom
 * of the card — still always there when removing is allowed, behind the same
 * confirm, and the only door. The host's toast + Undo arrive through
 * onCardDelete, which is what these tests hold on to.
 */

vi.mock("@phosphor-icons/react", () => {
  const Glyph = () => null;
  return { BookmarkSimple: Glyph, CalendarBlank: Glyph, CaretRight: Glyph, Heart: Glyph, PencilSimple: Glyph, Trash: Glyph };
});
vi.mock("@/components/cards/PlacePhotoGallery", () => ({ default: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
const del = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedDelete: (...a: unknown[]) => del(...(a as [])) }));
// Taking a pin off its day: the saved copy it makes comes back as "s9".
const unschedule = vi.fn(async () => ({ ok: true, created: { id: "s9" } }));
vi.mock("@/lib/scheduleCard", async (orig) => ({ ...(await orig<object>()), unscheduleCard: () => unschedule() }));

import MapPinPopup from "./MapPinPopup";
import type { Card } from "@/types/database";

// Shape of a real saved pin (Lucca, from TikTok) on the Tuscany map.
const card = {
  id: "c1",
  trip_id: "t1",
  day_id: null,
  place_id: "p1",
  status: "interested",
  position: 0,
  source_url: "https://vt.tiktok.com/x/",
  details: null,
  place: { id: "p1", title: "Lucca", type: "activity", sub_type: "self_directed", lat: 43.84, lng: 10.5, google_place_id: "g1" },
} as unknown as Card;

// A phone: the card's desktop/phone switch reads this. The day button is desktop
// only (16 Nov 2026), so its tests set `wide = true`.
let wide = false;
window.matchMedia = ((q: string) => ({
  matches: wide, media: q, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

afterEach(() => { cleanup(); vi.clearAllMocks(); wide = false; });

describe("MapPinPopup — removing a pin", () => {
  it("phone: Remove sits beside more, on the line with the doors; no bottom row (16 Nov 2026)", () => {
    render(<MapPinPopup card={card} onClose={() => {}} onCardDelete={() => {}} onCardUpdate={() => {}} />);
    const remove = screen.getByTestId("pin-remove");
    expect(remove.textContent).toBe("Remove");
    expect(screen.queryByRole("button", { name: "Remove from map" })).toBeNull();
    expect(remove.parentElement?.querySelector("[data-testid=pin-doors]")).toBeTruthy();
  });

  it("asks once, then removes", async () => {
    const onCardDelete = vi.fn();
    render(<MapPinPopup card={card} onClose={() => {}} onCardDelete={onCardDelete} onCardUpdate={() => {}} />);
    fireEvent.click(screen.getByTestId("pin-remove"));
    expect(screen.getByText("Remove Lucca from your map?")).toBeTruthy();
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Remove$/ }));
    await waitFor(() => expect(onCardDelete).toHaveBeenCalledWith("c1"));
  });

  it("offers no Remove where removing is not allowed (a guest's map)", () => {
    render(<MapPinPopup card={card} onClose={() => {}} />);
    expect(screen.queryByTestId("pin-remove")).toBeNull();
  });

  it("desktop keeps the quiet Remove from map link at the bottom", () => {
    wide = true;
    render(<MapPinPopup card={card} onClose={() => {}} onCardDelete={() => {}} onCardUpdate={() => {}} />);
    expect(screen.getByRole("button", { name: "Remove from map" })).toBeTruthy();
    expect(screen.queryByTestId("pin-remove")).toBeNull();
  });

  it("phone: a place on a day gets the same one question, saying it comes off that day too (16 Nov 2026)", async () => {
    const onDay = { ...card, status: "in_itinerary", day_id: "d1" } as unknown as Card;
    const onCardDelete = vi.fn();
    render(<MapPinPopup card={onDay} onClose={() => {}} onCardDelete={onCardDelete} onCardUpdate={() => {}} days={[{ id: "d1", day_number: 3, date: "2027-08-26" }] as never} tripId="t1" />);
    fireEvent.click(screen.getByTestId("pin-remove"));
    expect(screen.getByText("Remove Lucca from your map?")).toBeTruthy();
    expect(screen.getByText(/on Day 3 · it comes off that day too/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take it off the day" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Remove$/ }));
    await waitFor(() => expect(onCardDelete).toHaveBeenCalledWith("c1"));
  });

  it("desktop: a scheduled pin's Remove still offers to take it off its day", () => {
    wide = true;
    const onDay = { ...card, status: "in_itinerary", day_id: "d1" } as unknown as Card;
    render(<MapPinPopup card={onDay} onClose={() => {}} onCardDelete={() => {}} onCardUpdate={() => {}} days={[{ id: "d1", day_number: 3, date: "2027-08-26" }] as never} tripId="t1" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from map" }));
    expect(screen.getByText(/This place is on Day 3/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take it off the day" })).toBeTruthy();
  });

  it("taking it off the day tells the host it was a take-off, with the saved copy, so its toast says so (6 Oct 2026, taps audit)", async () => {
    const onDay = { ...card, status: "in_itinerary", day_id: "d1" } as unknown as Card;
    const onCardDelete = vi.fn();
    wide = true;
    render(<MapPinPopup card={onDay} onClose={() => {}} onCardDelete={onCardDelete} onCardUpdate={() => {}} onCardCreated={() => {}} days={[{ id: "d1", day_number: 3, date: "2027-08-26" }] as never} tripId="t1" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from map" }));
    fireEvent.click(screen.getByRole("button", { name: "Take it off the day" }));
    await waitFor(() => expect(onCardDelete).toHaveBeenCalledWith("c1", { savedId: "s9" }));
  });
});

describe("MapPinPopup — the face (6 Oct 2026, designer audit)", () => {
  const mafalda = {
    ...card, id: "c2", source_url: null,
    details: { notes: "**Intent**\nA specialist shop and eating spot in Colonnata, home of the famous cured lard.\n\n**Know before you go**\n- Cash is handy." },
    place: { id: "p2", title: "Mafalda Lardo di Colonnata IGP", type: "food", sub_type: "restaurant", lat: 44.08, lng: 10.15, google_place_id: "g2", rating: 4.7 },
  } as unknown as Card;

  it("one star and 4.7, not five stars", () => {
    render(<MapPinPopup card={mafalda} onClose={() => {}} onCardDelete={() => {}} onCardUpdate={() => {}} />);
    expect(screen.getAllByTestId("rating-star")).toHaveLength(1);
    expect(screen.getByText("4.7")).toBeTruthy();
  });

  it("the name wraps to two lines instead of truncating", () => {
    render(<MapPinPopup card={mafalda} onClose={() => {}} />);
    const h = screen.getByRole("heading", { name: "Mafalda Lardo di Colonnata IGP" });
    expect(h.className).toMatch(/line-clamp-2/);
    expect(h.className).not.toMatch(/\btruncate\b/);
  });

  it("the folded note shows its first sentence, never a raw **Intent**", () => {
    const { container } = render(<MapPinPopup card={mafalda} onClose={() => {}} onCardUpdate={() => {}} />);
    expect(container.textContent).not.toMatch(/\*\*/);
    expect(screen.getByText(/^A specialist shop and eating spot in Colonnata/)).toBeTruthy();
    // Opened on the phone: still the Intent only, never the whole "Know before you
    // go" list (16 Nov 2026: it pushed Less off the screen). The full note is the day card's.
    fireEvent.click(screen.getByRole("button", { name: "more" }));
    expect(container.textContent).not.toMatch(/\*\*/);
    expect(screen.getByTestId("pin-note-lead").textContent).toMatch(/^A specialist shop and eating spot in Colonnata/);
    expect(screen.queryByText("Intent")).toBeNull();
  });

  it("phone, opened, nothing written: no 'Add a note', no 'Who recommended it?', no Google Maps link (16 Nov 2026)", () => {
    const bare = { ...card, source_url: "https://maps.google.com/?cid=1", details: null } as unknown as Card;
    const { container } = render(<MapPinPopup card={bare} onClose={() => {}} onCardUpdate={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Show photos" }));
    expect(container.textContent).not.toMatch(/Add a note|Who recommended it\?|Open Google|Open ↗/);
    expect(screen.queryByTestId("pin-less")).toBeNull();
  });
});

describe("MapPinPopup — a pin on a day says which (6 Oct 2026, taps audit; desktop since 16 Nov 2026)", () => {
  const days = [{ id: "d1", day_number: 3, date: "2026-08-25" }] as never;
  beforeEach(() => { wide = true; });

  it("a scheduled pin shows Day 3 · Tue 25 Aug, linking to that day, and no Put on a day", () => {
    const onDay = { ...card, status: "in_itinerary", day_id: "d1" } as unknown as Card;
    render(<MapPinPopup card={onDay} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    const pill = screen.getByRole("link", { name: /Day 3/ });
    expect(pill.textContent).toContain("Tue 25 Aug");
    expect(pill.getAttribute("href")).toBe("/trips/t1/days/d1");
    expect(screen.queryByText("Put on a day")).toBeNull();
  });

  it("a saved pin with no day keeps Put on a day", () => {
    render(<MapPinPopup card={card} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    expect(screen.getByText("Put on a day")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Day 3/ })).toBeNull();
  });
});

describe("MapPinPopup — directions remember the app (6 Oct 2026, taps audit)", () => {
  // The disc was a Google place SEARCH (/maps/search/), two more taps to a
  // route. Now it is the card sheet's directions (lib/directions).
  afterEach(() => { window.localStorage.clear(); vi.unstubAllGlobals(); });

  it("nothing remembered: the chooser opens with Remember my choice, and Google goes straight to the route", () => {
    const open = vi.fn(() => null);
    vi.stubGlobal("open", open);
    render(<MapPinPopup card={card} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Directions" }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: /Remember my choice/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Google Maps/ }));
    expect(open).toHaveBeenCalledWith("https://www.google.com/maps/dir/?api=1&destination=43.84,10.5&destination_place_id=g1", "_blank");
    expect(window.localStorage.getItem("roam:directions-app")).toBe("google");
    expect(screen.queryByRole("switch", { name: /Remember my choice/ })).toBeNull();
  });

  it("an app remembered: one tap opens it on the route, no chooser", () => {
    window.localStorage.setItem("roam:directions-app", "waze");
    const open = vi.fn(() => null);
    vi.stubGlobal("open", open);
    render(<MapPinPopup card={card} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Directions" }));
    expect(open).toHaveBeenCalledWith("https://waze.com/ul?ll=43.84,10.5&navigate=yes", "_blank");
    expect(screen.queryByRole("switch", { name: /Remember my choice/ })).toBeNull();
  });

  it("never a Google place search", () => {
    const { container } = render(<MapPinPopup card={card} onClose={() => {}} />);
    expect(container.innerHTML).not.toMatch(/maps\/search/);
  });
});

describe("MapPinPopup — Put on a day goes through the host (7 Oct 2026, taps audit; desktop since 16 Nov 2026)", () => {
  const days = [{ id: "d1", day_number: 1, date: "2026-08-24" }, { id: "d2", day_number: 2, date: "2026-08-25" }] as never;
  beforeEach(() => { wide = true; });

  it("with onPutOnDay, a tap on a day hands that day to the host (which times it, with Undo) and closes", async () => {
    const onPutOnDay = vi.fn(async () => {});
    const onClose = vi.fn();
    render(<MapPinPopup card={card} onClose={onClose} onCardUpdate={() => {}} days={days} tripId="t1" onPutOnDay={onPutOnDay} />);
    fireEvent.click(screen.getByRole("button", { name: /Put on a day/ }));
    fireEvent.click(screen.getByRole("button", { name: /Day 2/ }));
    await waitFor(() => expect(onPutOnDay).toHaveBeenCalledWith(expect.objectContaining({ id: "d2" })));
    expect(onClose).toHaveBeenCalled();
  });
});

// Vivoli on the Tuscany map, as on his phone (16 Nov 2026).
describe("MapPinPopup — the phone popup matches the cards (16 Nov 2026)", () => {
  const vivoli = { ...card, status: "in_itinerary", day_id: "d1", details: { recommended_by: "TikTok", notes: "The viral one: the square affogato." }, place: { ...card.place!, title: "Vivoli", type: "food", sub_type: "dessert", rating: 4.5, website: "https://vivoli.it", phone: "055 292334" } } as unknown as Card;
  const days = [{ id: "d1", day_number: 5, date: "2026-08-28" }] as never;

  it("no day button; the doors are small and on the rating line, directions first", () => {
    render(<MapPinPopup card={vivoli} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    expect(screen.queryByRole("link", { name: /Day 5/ })).toBeNull();
    const doors = screen.getByTestId("pin-doors");
    expect(Array.from(doors.querySelectorAll("[aria-label]")).map((e) => e.getAttribute("aria-label"))).toEqual(["Directions", "Website", "Call"]);
    expect(screen.getByRole("button", { name: "Directions" }).className).toContain("w-[34px]");
  });

  it("one Recommended-by line that opens the post; no second star, no dotted links", () => {
    const { container } = render(<MapPinPopup card={vivoli} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    const line = screen.getByTestId("pin-rec-line");
    expect(line.textContent).toContain("Recommended by");
    expect(line.textContent).toContain("TikTok");
    // One line, and the whole line opens the post (16 Nov 2026: "consolidated").
    expect(line.tagName).toBe("A");
    expect(line.getAttribute("href")).toBe("https://vt.tiktok.com/x/");
    expect(screen.queryByTestId("pin-rec-link")).toBeNull();
    expect(line.textContent).not.toContain("Open");
    expect(container.textContent).not.toMatch(/via TikTok|from TikTok/);
    expect(container.innerHTML).not.toContain("decoration-dotted");
    expect(screen.getByTestId("pin-type-pill").textContent).toContain("Dessert");
  });

  // 22 Dec 2026, Brennan: "just press the photo to make it bigger and smaller". No Less button.
  it("pressing the photo folds back to the small card, with no Less button; the icons ride the more line", () => {
    render(<MapPinPopup card={vivoli} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    expect(screen.getByTestId("pin-doors").closest("div")?.textContent).toContain("more");
    fireEvent.click(screen.getByRole("button", { name: "more" }));
    expect(screen.queryByRole("button", { name: "Show photos" })).toBeNull();
    expect(screen.queryByTestId("pin-less")).toBeNull();
    fireEvent.click(screen.getByTestId("pin-photo"));
    expect(screen.getByRole("button", { name: "Show photos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "more" })).toBeTruthy();
  });

  it("the photo tile leaves when the big photo opens: one photo, never two", () => {
    render(<MapPinPopup card={vivoli} onClose={() => {}} onCardUpdate={() => {}} days={days} tripId="t1" />);
    fireEvent.click(screen.getByRole("button", { name: "Show photos" }));
    expect(screen.queryByRole("button", { name: "Show photos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hide photos" })).toBeNull();
  });
});

// 22 Dec 2026: "Don't make cards in here for pins that are going to be different from everywhere else in the app."
describe("MapPinPopup — the world map's card is the trip map's card, on a phone", () => {
  const world = (value: "wish" | "been", onChange = vi.fn()) => ({ planSeed: { destDisplay: "Lucca, Italy" }, onRemove: vi.fn(), kind: { value, onChange } });
  const place = { ...card, place: { ...(card.place as object), website: "https://x.it", phone: "+39 1" } } as unknown as Card;

  it("one line: the switch on the left, the discs on the right, the ink one first", () => {
    render(<MapPinPopup card={place} onClose={() => {}} wishlist={world("wish")} />);
    const line = screen.getByTestId("pin-kind-switch").parentElement!;
    const doors = screen.getByTestId("pin-doors");
    expect(line.contains(doors)).toBe(true);
    expect(Array.from(doors.children).map((d) => d.getAttribute("aria-label"))).toEqual(["Plan a journey to Lucca", "Website", "Call"]);
    expect(screen.queryByRole("button", { name: "Directions" })).toBeNull();
    expect(screen.queryByTestId("pin-remove")).toBeNull();
  });

  it("shows which side it is on, and moving back is the other half of the same switch", () => {
    const move = vi.fn();
    const { rerender } = render(<MapPinPopup card={place} onClose={() => {}} wishlist={world("wish", move)} />);
    expect(screen.getByTestId("pin-kind-wish").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("pin-kind-been"));
    expect(move).toHaveBeenLastCalledWith("been");
    rerender(<MapPinPopup card={place} onClose={() => {}} wishlist={world("been", move)} />);
    expect(screen.getByTestId("pin-kind-been").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("pin-kind-wish"));
    expect(move).toHaveBeenLastCalledWith("wish");
  });

  it("opened, the switch and discs stay on their line, and Remove is not on it", () => {
    const w = world("wish"), close = vi.fn();
    render(<MapPinPopup card={place} onClose={close} wishlist={w} />);
    fireEvent.click(screen.getByRole("button", { name: "Show photos" }));
    expect(screen.getByTestId("pin-kind-switch")).toBeTruthy();
    expect(screen.getAllByTestId("pin-doors")).toHaveLength(1);
    expect(screen.getByTestId("pin-kind-switch").parentElement!.contains(screen.getByTestId("pin-doors"))).toBe(true);
    expect(screen.getByTestId("pin-kind-switch").parentElement!.contains(screen.getByTestId("pin-remove"))).toBe(false);
    fireEvent.click(screen.getByTestId("pin-remove"));
    expect(w.onRemove).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it("opened on a phone held sideways, the card widens for the photo beside the words, and narrows when the photo is pressed", () => {
    render(<MapPinPopup card={place} onClose={() => {}} wishlist={world("wish")} anchorPos={{ x: 400, y: 290 }} small />);
    const pop = document.querySelector<HTMLElement>("[data-pin-popup]")!;
    const narrow = parseInt(pop.style.width);
    fireEvent.click(screen.getByRole("button", { name: "Show photos" }));
    expect(parseInt(pop.style.width)).toBe(narrow + 190);
    fireEvent.click(screen.getByTestId("pin-photo"));
    expect(parseInt(pop.style.width)).toBe(narrow);
  });

  it("a trip's pin has no switch, and keeps Remove on its line", () => {
    render(<MapPinPopup card={place} onClose={() => {}} onCardDelete={() => {}} />);
    expect(screen.queryByTestId("pin-kind-switch")).toBeNull();
    expect(screen.getByTestId("pin-remove")).toBeTruthy();
    expect(Array.from(screen.getByTestId("pin-doors").children).map((d) => d.getAttribute("aria-label"))).toEqual(["Directions", "Website", "Call"]);
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Card, Day } from "@/types/database";

/**
 * The card sheet after the designer audit (6 Oct 2026), rendered with his
 * Tuscany lunch — Buca di Sant'Antonio, Tue 24 Aug, 12:45–2:00 PM, with the
 * generated note exactly as stored.
 *
 * Gone from the surface: the "1h 15m" beside the times, the "NOTES" label, the
 * note's "Open … that day" point (the Hours row says it), and the Booked
 * switch. Booked's other door is the ⋯ menu, and it must still write
 * cards.confirmed the same way — that column feeds the row's Booked badge,
 * the Estimate and Re-plan.
 */

const writes = vi.hoisted(() => ({ calls: [] as Array<{ table: string; patch: Record<string, unknown> }> }));
vi.mock("@/lib/offline/queuedWrite", () => ({
  queuedUpdate: vi.fn(async (table: string, _m: unknown, patch: Record<string, unknown>) => { writes.calls.push({ table, patch }); return { error: null }; }),
  queuedDelete: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => {
  const make = (): Record<string, unknown> => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const k of ["from", "select", "not", "order", "limit", "eq", "in", "is", "update", "insert", "delete", "upsert", "neq"]) chain[k] = self;
    chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
    chain.single = () => Promise.resolve({ data: null, error: null });
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
    chain.auth = { getSession: () => Promise.resolve({ data: { session: null } }) };
    chain.storage = { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null }) }) };
    return chain;
  };
  return { createClient: () => make() };
});
vi.mock("./PlacePhotoGallery", () => ({ default: () => null }));

import CardBottomSheet from "./CardBottomSheet";

/** Desktop width (16 Nov 2026): the phone's ⋯ keeps only Booked and the directions app. */
const asDesktop = () => vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }));

const NOTE = "**Intent**\nOne of Lucca's oldest trattorias, serving traditional Lucchese food that has barely changed in decades.\n\n**Know before you go**\n- Booking ahead is strongly advised, especially for a group of seven.\n- The menu leans heavily on offal and game; the roast meats and handmade pasta are safer bets for children.\n- Prices are mid-to-high for Lucca; service is formal by local standards.\n- Open 12:30 – 2:30 PM, 7:30 – 10:00 PM that day";
const WEEK = ["Monday: Closed", "Tuesday: 12:30 – 2:30 PM, 7:30 – 10:00 PM", "Wednesday: 12:30 – 2:30 PM, 7:30 – 10:00 PM", "Thursday: 12:30 – 2:30 PM, 7:30 – 10:00 PM", "Friday: 12:30 – 2:30 PM, 7:30 – 10:00 PM", "Saturday: 12:30 – 2:30 PM, 7:30 – 10:00 PM", "Sunday: Closed"];

const days = [
  { id: "d1", trip_id: "t1", date: "2027-08-24", day_number: 1 },
  { id: "d2", trip_id: "t1", date: "2027-08-25", day_number: 2 },
] as unknown as Day[];

function buca(over: Partial<Card> = {}, hours: unknown = { weekday_text: WEEK }): Card {
  return {
    id: "c1", trip_id: "t1", day_id: "d1", place_id: "p1", status: "in_itinerary",
    start_time: "12:45:00", end_time: "14:00:00", confirmed: false, position: 0,
    details: { notes: NOTE }, source_url: null,
    place: {
      id: "p1", title: "Buca di Sant'Antonio", type: "food", sub_type: "restaurant",
      address: "Via della Cervia, 3, 55100 Lucca LU, Italy", lat: 43.84, lng: 10.5,
      rating: 4.6, price_level: 3, hours, google_place_id: "g1", details: {},
    },
    ...over,
  } as unknown as Card;
}

async function open(card: Card, extra: Record<string, unknown> = {}) {
  const onCardUpdate = vi.fn();
  await act(async () => {
    render(<CardBottomSheet card={card} onClose={() => {}} onCardUpdate={onCardUpdate} onCardDelete={() => {}} days={days} {...extra} />);
  });
  return { onCardUpdate };
}

beforeEach(() => { writes.calls = []; vi.unstubAllGlobals(); });

describe("CardBottomSheet — the designer-audit surface (6 Oct 2026)", () => {
  it("shows the times without a duration, and the note without a NOTES label", async () => {
    await open(buca());
    expect(screen.getByLabelText("Change the time").textContent).toMatch(/12:45 PM – 2:00 PM/);
    expect(screen.queryByText("1h 15m")).toBeNull();
    expect(screen.queryByText("Notes")).toBeNull();
    expect(screen.getByText(/One of Lucca's oldest trattorias/)).toBeTruthy();
  });

  it("a hotel has no time chip and no 'overnight'; its Check-in row shows the date and opens the times (17 Nov 2026)", async () => {
    const hotel = buca({ start_time: "15:00:00", end_time: "11:00:00", details: { check_out: "2027-08-27" } } as Partial<Card>);
    (hotel as unknown as { place: Record<string, unknown> }).place = { ...(hotel as unknown as { place: Record<string, unknown> }).place, title: "Hótel Borg", type: "logistics", sub_type: "hotel" };
    await open(hotel);
    expect(screen.queryByLabelText("Change the time")).toBeNull();
    expect(screen.queryByText("overnight")).toBeNull();
    expect(screen.getByTestId("checkin-value").textContent).toBe("Tue 24 Aug · 3:00 PM");
    expect(screen.getByTestId("checkout-value").textContent).toBe("Fri 27 Aug · 11:00 AM");
    expect(screen.getAllByLabelText("Change the stay's dates and times").length).toBe(2);
  });

  it("a port shows Docks and All aboard with the hours ashore, and no time chip (17 Nov 2026, Don)", async () => {
    const port = buca({ start_time: "07:00:00", end_time: "18:00:00", details: { notes: "Water shuttle required." } } as Partial<Card>);
    (port as unknown as { place: Record<string, unknown> }).place = { ...(port as unknown as { place: Record<string, unknown> }).place, title: "Grundarfjörður", type: "logistics", sub_type: "port", hours: null };
    await open(port);
    expect(screen.queryByLabelText("Change the time")).toBeNull();
    expect(screen.getByTestId("port-docks").textContent).toBe("Tue 24 Aug · 7:00 AM");
    expect(screen.getByTestId("port-aboard").textContent).toBe("Tue 24 Aug · 6:00 PM · 11 h ashore");
    expect(screen.getAllByLabelText("Change the port dates and times").length).toBe(2);
    expect(screen.getByText("Water shuttle required.")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: /night in port/ })).toBeNull();
  });

  it("a port's rows open the hotel calendar: tap the docking day, then the leaving day; Done writes nights (18 Nov 2026)", async () => {
    const port = buca({ start_time: "07:00:00", end_time: "18:00:00", details: { overnight: true, notes: "x" } } as Partial<Card>);
    (port as unknown as { place: Record<string, unknown> }).place = { ...(port as unknown as { place: Record<string, unknown> }).place, title: "Grundarfjörður", type: "logistics", sub_type: "port", hours: null };
    await open(port, { otherPortDays: {} });
    // the old overnight flag reads as one night
    expect(screen.getByTestId("port-aboard").textContent).toBe("Wed 25 Aug · 6:00 PM · 35 h ashore");
    await userEvent.click(screen.getAllByLabelText("Change the port dates and times")[1]);
    expect(screen.getByTestId("stay-summary").textContent).toBe("Tue 24 Aug → Wed 25 Aug · 1 night in port");
    expect(screen.getByLabelText("Docks time")).toBeTruthy();
    expect(screen.getByLabelText("All aboard time")).toBeTruthy();
    // first tap starts again: one day = leaves the same day
    await userEvent.click(screen.getByRole("button", { name: /^Tue 24 Aug/ }));
    expect(screen.getByTestId("stay-summary").textContent).toBe("Tue 24 Aug · same day");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    const write = writes.calls.find((w) => "details" in w.patch)!;
    expect(write.patch.details).toEqual({ notes: "x" });
    expect(write.patch.start_time).toBe("07:00:00");
    expect(write.patch.end_time).toBe("18:00:00");
  }, 20_000);

  it("another port's days carry the dot and can't be picked", async () => {
    const port = buca({ start_time: "07:00:00", end_time: "18:00:00", details: {} } as Partial<Card>);
    (port as unknown as { place: Record<string, unknown> }).place = { ...(port as unknown as { place: Record<string, unknown> }).place, title: "Grundarfjörður", type: "logistics", sub_type: "port", hours: null };
    await open(port, { otherPortDays: { "2027-08-25": "Ísafjörður" } });
    await userEvent.click(screen.getAllByLabelText("Change the port dates and times")[0]);
    const wed = screen.getByRole("button", { name: /^Wed 25 Aug/ }) as HTMLButtonElement;
    expect(wed.disabled).toBe(true);
    expect(wed.getAttribute("aria-label")).toContain("Ísafjörður that day");
    expect(screen.getByTestId("stay-legend").textContent).toBe("Ísafjörður that day");
  });

  it("phone: stars and price ride the address line; the category pill shows the place's icon (16 Nov 2026)", async () => {
    await open(buca());
    const onAddress = screen.getByTestId("address-rating");
    expect(onAddress.textContent).toBe(" · ★ 4.6 · €€€");
    expect(onAddress.className).toContain("md:hidden");
    expect(onAddress.className).toContain("shrink-0");
    // One line (16 Nov 2026, chunk 4): street and town, cut with … if long; the stars never cut.
    const short = screen.getByTestId("address-short");
    expect(short.textContent).toBe("Via della Cervia, 3, Lucca");
    expect(short.className).toContain("truncate");
    expect(onAddress.closest("button")?.getAttribute("aria-label")).toMatch(/^Directions to Via della Cervia/);
    expect(screen.getByTestId("type-pill-icon").textContent).toBe("restaurant");
  });

  it("a booked card says Booked beside its time, as the day row does; an unbooked one doesn't (16 Nov 2026)", async () => {
    const { unmount } = render(<CardBottomSheet card={buca({ confirmed: true } as Partial<Card>)} onClose={() => {}} days={days} />);
    await act(async () => {});
    const tag = screen.getByLabelText("Booked");
    expect(tag.textContent).toBe("Booked");
    expect(tag.closest("button")).toBeNull();
    unmount();
    render(<CardBottomSheet card={buca()} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(screen.queryByLabelText("Booked")).toBeNull();
  });

  it("Recommended by opens the post it came from; the Source link beside the time steps aside (16 Nov 2026)", async () => {
    const tiktok = { details: { notes: NOTE, recommended_by: "TikTok" }, source_url: "https://vt.tiktok.com/ZSabc123/" } as Partial<Card>;
    const { unmount } = render(<CardBottomSheet card={buca(tiktok)} onClose={() => {}} days={days} />);
    await act(async () => {});
    const link = screen.getByTestId("recommended-link") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("https://vt.tiktok.com/ZSabc123/");
    expect(link.textContent).toBe("Open on tiktok.com ↗");
    expect(screen.queryByLabelText("Source")).toBeNull();
    unmount();
    // A map pick's Google link is not what you saw, and the address already opens it:
    // no link under the name, and no Source beside the time either.
    render(<CardBottomSheet card={buca({ ...tiktok, source_url: "https://maps.google.com/?cid=1" })} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(screen.queryByTestId("recommended-link")).toBeNull();
    expect(screen.queryByLabelText("Source")).toBeNull();
  });

  it("My Tuscan Kitchen: the saved class page is on the website's own site, so 🌐 opens it and Source steps aside (16 Nov 2026)", async () => {
    const base = buca({ source_url: "https://www.ariannandfriends.com/cooking-classes/pizza-dessert-cooking/" } as Partial<Card>);
    const card = { ...base, place: { ...base.place!, website: "https://www.ariannandfriends.com/cooking-classes/?utm_source=googlemybusiness" } } as Card;
    render(<CardBottomSheet card={card} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(screen.getByLabelText("Website").getAttribute("href")).toBe("https://www.ariannandfriends.com/cooking-classes/pizza-dessert-cooking/");
    expect(screen.queryByLabelText("Source")).toBeNull();
  });

  it("Source beside the time: a real page shows it, a Google Maps page doesn't, a travel route says Directions (16 Nov 2026)", async () => {
    const at = async (url: string) => {
      const r = render(<CardBottomSheet card={buca({ source_url: url } as Partial<Card>)} onClose={() => {}} days={days} />);
      await act(async () => {});
      return r;
    };
    let r = await at("https://maps.google.com/?cid=1406850470182821112");
    expect(screen.queryByLabelText("Source")).toBeNull();
    r.unmount();
    r = await at("https://www.galleriaaccademiafirenze.it/en/tickets/");
    expect(screen.getByLabelText("Source")).toBeTruthy();
    r.unmount();
    await at("https://www.google.com/maps/dir/?api=1&destination=43.8,10.5");
    expect(screen.getByLabelText("Directions")).toBeTruthy();
  });

  it("drops the note's 'Open … that day' point when the Hours row is there, and keeps it when not", async () => {
    const { unmount } = render(<CardBottomSheet card={buca()} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(screen.getByLabelText("Opening hours")).toBeTruthy();
    expect(screen.queryByText(/that day/)).toBeNull();
    expect(screen.getByText(/Booking ahead is strongly advised/)).toBeTruthy();
    unmount();
    // No hours on the place → no Hours row → the note's line is the only place it is said.
    render(<CardBottomSheet card={buca({}, null)} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(screen.queryByLabelText("Opening hours")).toBeNull();
    expect(screen.getByText(/Open 12:30 – 2:30 PM, 7:30 – 10:00 PM that day/)).toBeTruthy();
  });

  // Hours speak up top only when they change the plan (7 Oct 2026, mock t04).
  // Buca's real hours as periods too: Tue–Sat 12:30–2:30 PM and 7:30–10:00 PM.
  const PERIODS = [2, 3, 4, 5, 6].flatMap((d) => [
    { open: { day: d, time: "1230" }, close: { day: d, time: "1430" } },
    { open: { day: d, time: "1930" }, close: { day: d, time: "2200" } },
  ]);
  const withPeriods = { weekday_text: WEEK, periods: PERIODS };
  const clash = () => screen.queryByLabelText("Opening hours clash");

  it("a visit that fits says nothing up top; the week is a quiet Hours row at the bottom (7 Oct 2026)", async () => {
    await open(buca({}, withPeriods));
    expect(clash()).toBeNull();
    const row = screen.getByLabelText("Opening hours");
    expect(row.textContent).toBe("Hours12:30 – 2:30 PM, 7:30 – 10:00 PM");
    // Below the note, as it was before 73c7213.
    const note = screen.getByText(/Booking ahead is strongly advised/);
    expect(note.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const week = screen.getByText("Monday").closest("ul")!;
    expect(week.hidden).toBe(true);
    await userEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(week.hidden).toBe(false);
    expect(within(week).getAllByText("Closed")).toHaveLength(2);
  });

  it("closed on the card's day: 'Closed on Monday' under the time, in sienna", async () => {
    await open(buca({ day_id: "d0" } as Partial<Card>, withPeriods), { days: [...days, { id: "d0", trip_id: "t1", date: "2027-08-23", day_number: 0 }] });
    const line = clash()!;
    expect(line.textContent).toBe("Closed on Monday");
    expect((line as HTMLElement).style.color).toBe("rgb(176, 84, 31)");
    expect(line.querySelector("svg")).toBeTruthy();
    const time = screen.getByLabelText("Change the time");
    const note = screen.getByText(/Booking ahead is strongly advised/);
    expect(time.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The Hours row stays at the bottom.
    expect(note.compareDocumentPosition(screen.getByLabelText("Opening hours")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("arriving before it opens: 'Opens 12:30 PM — after you arrive'", async () => {
    await open(buca({ start_time: "11:30:00", end_time: "13:00:00" }, withPeriods));
    expect(clash()!.textContent).toBe("Opens 12:30 PM — after you arrive");
  });

  it("finishing after it closes: 'Closes 10:00 PM — before you finish'", async () => {
    await open(buca({ start_time: "20:30:00", end_time: "22:30:00" }, withPeriods));
    expect(clash()!.textContent).toBe("Closes 10:00 PM — before you finish");
  });

  it("a place closing 2 AM next day does not clash with an 11 PM end, and its week says '(next day)'", async () => {
    const late = {
      weekday_text: ["Monday: 6:00 PM – 2:00 AM", "Tuesday: 6:00 PM – 2:00 AM", "Wednesday: 6:00 PM – 2:00 AM", "Thursday: 6:00 PM – 2:00 AM", "Friday: 6:00 PM – 2:00 AM", "Saturday: 6:00 PM – 2:00 AM", "Sunday: 6:00 PM – 2:00 AM"],
      periods: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: { day: d, time: "1800" }, close: { day: (d + 1) % 7, time: "0200" } })),
    };
    await open(buca({ start_time: "21:00:00", end_time: "23:00:00" }, late));
    expect(clash()).toBeNull();
    expect(screen.getByLabelText("Opening hours").textContent).toBe("Hours6:00 PM – 2:00 AM (next day)");
  });

  it("no time on the card, or no hours known: nothing up top", async () => {
    const { unmount } = render(<CardBottomSheet card={buca({ start_time: null, end_time: null } as Partial<Card>, withPeriods)} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(clash()).toBeNull();
    unmount();
    render(<CardBottomSheet card={buca({ start_time: "08:00:00" }, null)} onClose={() => {}} days={days} />);
    await act(async () => {});
    expect(clash()).toBeNull();
  });

  it("on the phone the ⋯ holds Booked, not Move / Repeat / Take off (16 Nov 2026)", async () => {

    await open(buca());
    await userEvent.click(screen.getByLabelText("More options"));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Booked" })).toBeTruthy();
    for (const gone of ["Move to day", "Repeat on other days", "Take off this day"]) expect(within(menu).queryByText(gone)).toBeNull();
  });

  it("has no Booked switch on the surface; Booked is in the ⋯ and writes cards.confirmed", async () => {
    asDesktop();
    const { onCardUpdate } = await open(buca());
    expect(screen.queryByText("Booked")).toBeNull();
    await userEvent.click(screen.getByLabelText("More options"));
    const menu = screen.getByRole("menu");
    const booked = within(menu).getByRole("menuitemcheckbox", { name: "Booked" });
    expect(booked.getAttribute("aria-checked")).toBe("false");
    // On desktop, Move / Repeat / Take off still there beside it.
    expect(within(menu).getByText("Move to day")).toBeTruthy();
    expect(within(menu).getByText("Take off this day")).toBeTruthy();
    await userEvent.click(booked);
    expect(writes.calls).toContainEqual({ table: "cards", patch: { confirmed: true } });
    expect(onCardUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", confirmed: true }));
    // The menu stays open and the switch shows the new state.
    expect(within(screen.getByRole("menu")).getByRole("menuitemcheckbox", { name: "Booked" }).getAttribute("aria-checked")).toBe("true");
  });

  it("Take off this day reports itself to the host as a take-off, not a delete, so the toast can say so (6 Oct 2026, taps audit)", async () => {
    asDesktop();
    const onCardDelete = vi.fn();
    await open(buca(), { onCardDelete });
    await userEvent.click(screen.getByLabelText("More options"));
    await userEvent.click(within(screen.getByRole("menu")).getByText("Take off this day"));
    // No saved copy came back from this stub, so savedId is null; the flag is what matters.
    await waitFor(() => expect(onCardDelete).toHaveBeenCalledWith("c1", { savedId: null }));
  });

  it("a saved (not scheduled) restaurant still reaches Booked — the ⋯ shows for it alone", async () => {
    await open(buca({ status: "interested", day_id: null, start_time: null, end_time: null } as unknown as Partial<Card>));
    await userEvent.click(screen.getByLabelText("More options"));
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitemcheckbox").map((b) => b.textContent)).toEqual(["Booked"]);
    expect(within(menu).queryByText("Move to day")).toBeNull();
  });

  it("a grocery store has no Booked: only what applies is in the ⋯ (6 Dec 2026)", async () => {
    asDesktop();
    const shop = buca();
    shop.place = { ...shop.place!, title: "Esselunga", type: "logistics", sub_type: "grocery" } as Card["place"];
    await open(shop);
    await userEvent.click(screen.getByLabelText("More options"));
    const menu = screen.getByRole("menu");
    expect(within(menu).queryByRole("menuitemcheckbox", { name: "Booked" })).toBeNull();
    expect(within(menu).getByText("Move to day")).toBeTruthy();
  });

  it("a tour moves and comes off a day but does not repeat (6 Dec 2026)", async () => {
    asDesktop();
    const tour = buca();
    tour.place = { ...tour.place!, title: "Castle walk", type: "activity", sub_type: "guided" } as Card["place"];
    await open(tour, { onCardDelete: vi.fn() });
    await userEvent.click(screen.getByLabelText("More options"));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Booked" })).toBeTruthy();
    expect(within(menu).getByText("Move to day")).toBeTruthy();
    expect(within(menu).getByText("Take off this day")).toBeTruthy();
    expect(within(menu).queryByText("Repeat on other days")).toBeNull();
  });

  it("a guest sees no ⋯ and no Booked", async () => {
    await open(buca(), { readOnly: true });
    expect(screen.queryByLabelText("More options")).toBeNull();
    expect(screen.queryByText("Booked")).toBeNull();
  });
});

describe("CardBottomSheet — directions remember the app (6 Oct 2026, taps audit)", () => {
  const ADDR = "Directions to Via della Cervia, 3, 55100 Lucca LU, Italy";
  beforeEach(() => { window.localStorage.clear(); window.open = vi.fn() as unknown as typeof window.open; });

  it("first time: the chooser, Google opens the route, and Remember (on by default) skips the chooser next time", async () => {
    await open(buca());
    await userEvent.click(screen.getByLabelText(ADDR));
    expect(screen.getByText("Get directions to")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Remember my choice" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(screen.getByText("Google Maps"));
    expect(window.open).toHaveBeenCalledWith("https://www.google.com/maps/dir/?api=1&destination=43.84,10.5&destination_place_id=g1", "_blank");
    expect(window.localStorage.getItem("roam:directions-app")).toBe("google");
    // Remembered: the address goes straight to Google, and offers the other app once.
    (window.open as unknown as ReturnType<typeof vi.fn>).mockClear();
    await userEvent.click(screen.getByLabelText(ADDR));
    expect(screen.queryByText("Get directions to")).toBeNull();
    expect(window.open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/www\.google\.com\/maps\/dir\//), "_blank");
    // The switch lives in ⋯ now, not as a line under the address (16 Nov 2026).
    expect(screen.queryByRole("button", { name: "Use Waze instead" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More options" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Directions in Waze" }));
    expect(window.localStorage.getItem("roam:directions-app")).toBe("waze");
    await userEvent.click(screen.getByLabelText(ADDR));
    expect(window.open).toHaveBeenLastCalledWith("https://waze.com/ul?ll=43.84,10.5&navigate=yes", "_blank");
  });

  it("with Remember turned off, the chooser keeps asking", async () => {
    await open(buca());
    await userEvent.click(screen.getByLabelText(ADDR));
    await userEvent.click(screen.getByRole("switch", { name: "Remember my choice" }));
    await userEvent.click(screen.getByText("Waze"));
    expect(window.localStorage.getItem("roam:directions-app")).toBeNull();
    await userEvent.click(screen.getByLabelText(ADDR));
    expect(screen.getByText("Get directions to")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /instead$/ })).toBeNull();
  });
});

describe("CardBottomSheet — previewed from the add sheet (6 Oct 2026, taps audit)", () => {
  const saved = () => buca({ status: "interested", day_id: null as unknown as string, start_time: null, end_time: null });

  it("the button names the day, runs the row's Add, and closes back to the sheet", async () => {
    const onAdd = vi.fn(async () => true);
    const onClose = vi.fn();
    await act(async () => {
      render(<CardBottomSheet card={saved()} onClose={onClose} days={days} addToDay={{ label: "Tue 25 Aug", onAdd }} />);
    });
    expect(screen.queryByText("Put on a day")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add to Tue 25 Aug" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText("Put on a day")).toBeNull(); // no second day list
  });

  it("a failed add keeps the card open", async () => {
    const onClose = vi.fn();
    await act(async () => {
      render(<CardBottomSheet card={saved()} onClose={onClose} days={days} addToDay={{ label: "Tue 25 Aug", onAdd: async () => false }} />);
    });
    await userEvent.click(screen.getByRole("button", { name: "Add to Tue 25 Aug" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("anywhere else, Put on a day is unchanged", async () => {
    await open(saved());
    expect(screen.getByRole("button", { name: "Put on a day" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Add to / })).toBeNull();
  });
});

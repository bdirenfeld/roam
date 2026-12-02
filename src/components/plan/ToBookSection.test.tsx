// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import journeys from "@/lib/booking/fixtures/journeys.json";
import type { BookingFile } from "@/lib/booking/files";

/**
 * Bookings, the owner's view (6 Oct 2026 redesign, mock approved): three rows,
 * ONE mark each (○ to book, green ✓ booked, dashed – not needed), one short
 * line, the whole row is the tap; the mark opens Booked / Not needed / Clear;
 * one "Book N on Kayak" button; a quiet "Upload a confirmation" link; uploads
 * inside their row; "Other files (n)" only when there are any. Owner only.
 * Driven with real journeys from the live database.
 */

type J = { id: string; title: string; trip: Record<string, unknown>; home: { airport: string | null; country: string | null }; days: unknown[]; cards: unknown[]; birthdates: unknown[] };
const J_ = (title: string) => (journeys as unknown as J[]).find((j) => j.title === title)!;
/** Tuscany with the villa taken away: Flights, Stays and Car all open. */
const tuscanyOpen = (): J => {
  const t = J_("Tuscany");
  return { ...t, cards: t.cards.filter((c) => (c as { place?: { title?: string } }).place?.title !== "Villa Zambaldi") };
};
const NY_OUT_DAY = "3566d88c-51ad-4211-aa2e-3b9af0117087"; // New York (Mia & Daddy), 23 Jul

let journey: J;
let signedIn: string | null;
/** Profile fields to lay over the journey's owner (6 Oct 2026: home currency and Kayak site). */
let homeOverride: Record<string, string | null> = {};
const OWNER = "owner-1";

function query(table: string) {
  const single = () => {
    if (table === "trips") return { ...journey.trip, id: journey.id, user_id: OWNER };
    if (table === "users") return { home_airport: journey.home.airport, home_country: journey.home.country, passport_country: null, ...homeOverride };
    return null;
  };
  const list = () => (table === "days" ? journey.days : table === "cards" ? journey.cards : table === "people" ? journey.birthdates.map((b) => ({ birthdate: b })) : []);
  const q: Record<string, unknown> = {};
  q.select = () => q; q.eq = () => q; q.not = () => q;
  q.maybeSingle = () => Promise.resolve({ data: single() });
  q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve({ data: list() }).then(res, rej);
  return q;
}
const client = { from: query, auth: { getSession: () => Promise.resolve({ data: { session: signedIn ? { user: { id: signedIn } } : null } }) } };
vi.mock("@/lib/supabase/client", () => ({ createClient: () => client }));
const toast = vi.fn();
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const queuedUpdate = vi.fn((...args: unknown[]) => args && Promise.resolve({ queued: false, error: null as null | { message: string } }));
// Book by has its own tests (BookBySection.test); here it would ask Supabase who is signed in (29 Nov 2026 CI).
vi.mock("./BookBySection", () => ({ default: () => null }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedUpdate: (...a: unknown[]) => queuedUpdate(...a) }));

import ToBookSection from "./ToBookSection";

const fetchMock = vi.fn((...args: unknown[]) => args && Promise.resolve({ ok: true, json: () => Promise.resolve({ airports: ["PSA", "FLR"] }) }));
beforeEach(() => { signedIn = OWNER; homeOverride = {}; vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const rowOf = (key: string) => screen.getByTestId(`to-book-${key}-row`);
const flightsReady = () => waitFor(() => expect(rowOf("flights").getAttribute("href")).toContain("YYZ-PSA,FLR"));
const file = (over: Partial<BookingFile>): BookingFile => ({
  id: "f1", source: "attachment", fileName: "AC890.pdf", url: "https://signed/AC890.pdf", type: "application/pdf",
  row: "flights", label: "Air Canada", detail: "on LaGuardia Airport", createdAt: "2026-07-01T00:00:00Z", ...over,
});

describe("Bookings: three rows, one mark each", () => {
  it("Tuscany, as the mock: Flights and Car to book, Stays booked by the villa, one button", async () => {
    journey = J_("Tuscany");
    const onOwner = vi.fn();
    render(<ToBookSection tripId="tuscany-a" onImport={() => {}} onOwner={onOwner} />);
    await flightsReady();
    expect(onOwner).toHaveBeenCalledWith(true);

    const flights = screen.getByTestId("to-book-flights");
    expect(flights.dataset.state).toBe("open");
    expect(rowOf("flights").textContent).toBe("FlightsToronto → Pisa · 7 people›");
    // The row IS the tap: a real link to the filled-in Kayak search.
    expect(rowOf("flights").getAttribute("href")).toBe("https://www.ca.kayak.com/flights/YYZ-PSA,FLR/2027-08-23/2027-09-04/4adults/children-10-8-5?sort=bestflight_a");
    expect(rowOf("flights").getAttribute("target")).toBe("_blank");

    expect(screen.getByTestId("to-book-stays").dataset.state).toBe("booked");
    expect(rowOf("stays").textContent).toBe("StaysVilla Zambaldi · 11 nights›");
    expect(rowOf("stays").tagName).toBe("BUTTON");

    expect(rowOf("car").textContent).toBe("CarPisa airport · 7 seats›");
    expect(rowOf("car").getAttribute("href")).toBe("https://www.ca.kayak.com/cars/PSA/2027-08-24-14h/2027-09-04-10h?sort=rank_a&fs=carcapacity=pas_7_X");

    // One mark per row, a 44px target, and it is a checkbox (28 Nov 2026); no ⋯, no ↗, no section labels.
    const mark = within(flights).getByRole("checkbox", { name: /^Flights: still to book./ });
    expect(mark.className).toContain("w-11 h-11");
    expect(within(screen.getByTestId("to-book-stays")).getByRole("checkbox", { name: /^Stays: booked./ })).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /options/ })).toBeNull();
    const all = screen.getByTestId("to-book").textContent!;
    for (const gone of ["↗", "⋯", "To book", "Uploaded", "No documents yet"]) expect(all).not.toContain(gone);

    // ONE primary button, and the quiet upload link under it.
    expect(screen.getByRole("button", { name: "Book 2 on Kayak" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upload a booking" })).toBeTruthy();
    // No Other files when there are none.
    expect(screen.queryByText(/Other files/)).toBeNull();
    // The count: three marks, three rows, the button, the link — and nothing else to tap.
    const box = within(screen.getByTestId("to-book"));
    // The count: three marks, three rows, the button, the link, and the Tours row (2 Dec 2026).
    expect(box.getAllByRole("checkbox").length + box.getAllByRole("button").length + box.getAllByRole("link").length).toBe(3 + 3 + 1 + 1 + 1);
    // Tours: a plain link to Viator with Roam's partner tag; no circle while nothing is booked, never in Book on Kayak.
    const tours = screen.getByTestId("to-book-tours-row");
    expect(tours.textContent).toBe("ToursTuscany · tours and day trips on Viator›");
    expect(tours.getAttribute("href")).toBe("https://www.viator.com/searchResults/all?text=Tuscany&pid=P00335507&mcid=42383&medium=link");
    expect(tours.getAttribute("target")).toBe("_blank");
    expect(screen.getByTestId("to-book-tours").querySelector(".rounded-full")).toBeNull();
    expect(screen.getByTestId("to-book-hint").textContent).toBe("Tap a circle to tick it");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("the circle is a checkbox (28 Nov 2026): a tap ticks with Undo and asks nothing; a tap again unticks", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-tick" />);
    const flights = await screen.findByTestId("to-book-flights");
    await userEvent.click(within(flights).getByRole("checkbox", { name: /^Flights: still to book./ }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: { flights: "booked" } });
    await waitFor(() => expect(screen.getByTestId("to-book-flights").dataset.state).toBe("booked"));
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "Flights: booked", undo: expect.any(Function) }));
    expect(screen.queryByTestId("to-book-cost")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.click(within(screen.getByTestId("to-book-flights")).getByRole("checkbox", { name: /^Flights: booked./ }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: {} });
    await waitFor(() => expect(screen.getByTestId("to-book-flights").dataset.state).toBe("open"));
  });

  it("unticking a row its Booked cards tick saves Not booked yet; ticking it again clears that", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-untick" />);
    const stays = await screen.findByTestId("to-book-stays");
    await userEvent.click(within(stays).getByRole("checkbox", { name: /^Stays: booked./ }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: { stays: "open" } });
    await waitFor(() => expect(screen.getByTestId("to-book-stays").dataset.state).toBe("open"));
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "Stays: not booked" }));
    await userEvent.click(within(screen.getByTestId("to-book-stays")).getByRole("checkbox", { name: /^Stays: still to book./ }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: {} });
  });

  it("the mark opens Booked / Not needed; Not needed saves, dashes the row, and offers Undo", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-b" />);
    const car = await screen.findByTestId("to-book-car");
    fireEvent.contextMenu(within(car).getByRole("checkbox", { name: /^Car: still to book./ }));
    const menu = within(car).getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Booked", "Not needed"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Not needed" }));

    expect(queuedUpdate).toHaveBeenCalledWith("trips", { id: journey.id }, { booking_checklist: { car: "skip" } });
    await waitFor(() => expect(screen.getByTestId("to-book-car").dataset.state).toBe("skip"));
    expect(rowOf("car").textContent).toContain("Not needed");
    expect(rowOf("car").tagName).toBe("BUTTON");
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: "Car: not needed", undo: expect.any(Function) }));
    // Not needed is out of the button's count.
    expect(screen.getByRole("button", { name: "Book 1 on Kayak" })).toBeTruthy();

    // A choice is set, so the menu now offers Clear; a tap on the dashed row opens it too.
    await userEvent.click(rowOf("car"));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Booked", "Not needed", "Clear"]);

    const undo = (toast.mock.calls[0][0] as { undo: () => Promise<void> }).undo;
    await undo();
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: {} });
    await waitFor(() => expect(screen.getByTestId("to-book-car").dataset.state).toBe("open"));
  });

  it("a refused write puts the row back and says so", async () => {
    journey = J_("Tuscany");
    queuedUpdate.mockResolvedValueOnce({ queued: false, error: { message: "no" } });
    render(<ToBookSection tripId="tuscany-c" />);
    const flights = await screen.findByTestId("to-book-flights");
    fireEvent.contextMenu(within(flights).getByRole("checkbox", { name: /^Flights: / }));
    await userEvent.click(within(flights).getByRole("menuitem", { name: "Booked" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ message: "Couldn't save that. Try again." }));
    expect(screen.getByTestId("to-book-flights").dataset.state).toBe("open");
    expect(screen.queryByTestId("to-book-cost")).toBeNull();
  });

  it("a guest sees nothing, is told apart, and nothing is asked", async () => {
    journey = J_("Tuscany");
    signedIn = "guest-9";
    const onOwner = vi.fn();
    const { container } = render(<ToBookSection tripId="tuscany-d" onOwner={onOwner} />);
    await waitFor(() => expect(onOwner).toHaveBeenCalledWith(false));
    expect(container.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed out (no session) sees nothing", async () => {
    journey = J_("Tuscany");
    signedIn = null;
    const { container } = render(<ToBookSection tripId="tuscany-e" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.innerHTML).toBe("");
  });
});

describe("uploads inside their row", () => {
  it("New York: the flights' confirmation names the booking and opens from the row", async () => {
    journey = J_("New York (Mia & Daddy)");
    const onOpenFile = vi.fn();
    const f = file({});
    render(<ToBookSection tripId="nyc-a" files={[f]} onOpenFile={onOpenFile} />);
    await waitFor(() => expect(screen.getByTestId("to-book-flights").dataset.state).toBe("booked"));
    expect(rowOf("flights").textContent).toBe("FlightsAir Canada · confirmation›");
    await userEvent.click(rowOf("flights"));
    expect(onOpenFile).toHaveBeenCalledWith(f);
    expect(push).not.toHaveBeenCalled();
    // One row still to book (the car): the button counts it. No airport call.
    expect(screen.getByRole("button", { name: "Book 1 on Kayak" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("booked with no file: the row opens the day its flight is on", async () => {
    journey = J_("New York (Mia & Daddy)");
    const leave = vi.fn();
    render(<ToBookSection tripId="nyc-b" onLeave={leave} />);
    await waitFor(() => expect(screen.getByTestId("to-book-flights").dataset.state).toBe("booked"));
    expect(rowOf("flights").textContent).toBe("Flights23 Jul and 26 Jul›");
    await userEvent.click(rowOf("flights"));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(`/trips/nyc-b/days/${NY_OUT_DAY}`);
  });

  it("two files on a row unfold under it, each opening on its own", async () => {
    journey = J_("New York (Mia & Daddy)");
    const onOpenFile = vi.fn();
    const back = file({ id: "f2", fileName: "AC891.pdf" });
    render(<ToBookSection tripId="nyc-c" files={[file({}), back]} onOpenFile={onOpenFile} />);
    await waitFor(() => expect(screen.getByTestId("to-book-flights").dataset.state).toBe("booked"));
    expect(screen.queryByTestId("to-book-flights-files")).toBeNull();
    await userEvent.click(rowOf("flights"));
    const list = screen.getByTestId("to-book-flights-files");
    await userEvent.click(within(list).getByRole("button", { name: "AC891.pdf" }));
    expect(onOpenFile).toHaveBeenCalledWith(back);
  });

  it("an upload record in a row can be removed from the mark's menu", async () => {
    journey = J_("New York (Mia & Daddy)");
    const remove = vi.fn();
    render(<ToBookSection tripId="nyc-d" files={[file({ id: "doc-1", source: "document", url: null })]} onRemoveDocument={remove} />);
    const flights = await screen.findByTestId("to-book-flights");
    await waitFor(() => expect(flights.dataset.state).toBe("booked"));
    expect(rowOf("flights").textContent).toBe("FlightsAir Canada · confirmation›");
    fireEvent.contextMenu(within(flights).getByRole("checkbox", { name: /^Flights: booked./ }));
    await userEvent.click(within(flights).getByRole("menuitem", { name: "Remove the upload" }));
    expect(remove).toHaveBeenCalledWith("doc-1");
  });

  it("files that match no row are a quiet Other files (n) link that unfolds", async () => {
    journey = J_("Tuscany");
    const onOpenFile = vi.fn();
    const ticket = file({ id: "t1", row: null, fileName: "Uffizi tickets.pdf", label: null, detail: "on Uffizi Gallery" });
    render(<ToBookSection tripId="tuscany-o" files={[ticket]} onOpenFile={onOpenFile} />);
    const other = await screen.findByRole("button", { name: "Other files (1)" });
    expect(screen.queryByTestId("to-book-other")).toBeNull();
    await userEvent.click(other);
    await userEvent.click(within(screen.getByTestId("to-book-other")).getByRole("button", { name: /Uffizi tickets\.pdf/ }));
    expect(onOpenFile).toHaveBeenCalledWith(ticket);
  });

  it("the upload link runs the host's upload", async () => {
    journey = J_("Tuscany");
    const onImport = vi.fn();
    render(<ToBookSection tripId="tuscany-u" onImport={onImport} />);
    await userEvent.click(await screen.findByRole("button", { name: "Upload a booking" }));
    expect(onImport).toHaveBeenCalledTimes(1);
  });
});

describe("Book N on Kayak, and Stays opening Where to stay", () => {
  it("a computer: every Kayak tab in one click, then Where to stay", async () => {
    journey = tuscanyOpen();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(min-width: 768px)" }));
    const opened: string[] = [];
    const open = vi.fn((url: string) => { opened.push(url); return {} as Window; });
    vi.stubGlobal("open", open);
    const leave = vi.fn();
    render(<ToBookSection tripId="tuscany-f" onLeave={leave} />);
    await flightsReady();
    await userEvent.click(screen.getByRole("button", { name: "Book 3 on Kayak" }));
    expect(opened).toEqual([
      "https://www.ca.kayak.com/flights/YYZ-PSA,FLR/2027-08-23/2027-09-04/4adults/children-10-8-5?sort=bestflight_a",
      "https://www.ca.kayak.com/cars/PSA/2027-08-24-14h/2027-09-04-10h?sort=rank_a&fs=carcapacity=pas_7_X",
    ]);
    expect((open.mock.calls[0] as unknown[])[1]).toBe("_blank");
    expect(leave).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/trips/tuscany-f/plan?stays=1");
  });

  it("a phone: one search per tap, the rest wait as a dark Next button (6 Oct 2026)", async () => {
    journey = tuscanyOpen();
    const opened: string[] = [];
    vi.stubGlobal("open", vi.fn((url: string) => { opened.push(url); return {} as Window; }));
    render(<ToBookSection tripId="tuscany-p" />);
    await flightsReady();
    await userEvent.click(screen.getByRole("button", { name: "Book 3 on Kayak" }));
    expect(opened.length).toBe(1);
    expect(opened[0]).toContain("/flights/");
    await userEvent.click(screen.getByRole("button", { name: "Next: book car on Kayak" }));
    expect(opened.length).toBe(2);
    expect(opened[1]).toContain("/cars/");
    expect(push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Next: Where to stay" }));
    expect(push).toHaveBeenCalledWith("/trips/tuscany-p/map?stays=1");
  });

  it("a computer goes to the Plan's Where to stay", async () => {
    journey = tuscanyOpen();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(min-width: 768px)" }));
    render(<ToBookSection tripId="tuscany-g" />);
    await screen.findByTestId("to-book-stays");
    expect(rowOf("stays").textContent).toBe("StaysLucca · 11 nights›");
    await userEvent.click(rowOf("stays"));
    expect(push).toHaveBeenCalledWith("/trips/tuscany-g/plan?stays=1");
  });

  it("Stays booked (the villa) and no file: the row opens the day the villa is on, not Where to stay (6 Oct 2026)", async () => {
    journey = J_("Tuscany");
    const open = vi.fn(() => ({}) as Window);
    vi.stubGlobal("open", open);
    render(<ToBookSection tripId="tuscany-h" />);
    await screen.findByTestId("to-book-stays");
    await userEvent.click(rowOf("stays"));
    expect(open).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalledWith("/trips/tuscany-h/map?stays=1");
    expect(push).toHaveBeenCalledWith(expect.stringMatching(new RegExp("^/trips/tuscany-h/days/")));
  });

  it("Stays booked WITH its hotel's file: the row opens the file, Where to stay moves to the mark's menu", async () => {
    journey = J_("Tuscany");
    const onOpenFile = vi.fn();
    const villa = file({ id: "v", row: "stays", fileName: "Villa Zambaldi.pdf", label: "Villa Zambaldi" });
    render(<ToBookSection tripId="tuscany-m" files={[villa]} onOpenFile={onOpenFile} />);
    const stays = await screen.findByTestId("to-book-stays");
    await userEvent.click(rowOf("stays"));
    expect(onOpenFile).toHaveBeenCalledWith(villa);
    fireEvent.contextMenu(within(stays).getByRole("checkbox", { name: /^Stays: booked./ }));
    expect(within(stays).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Booked", "Not needed", "Not booked yet", "Where to stay"]);
    await userEvent.click(within(stays).getByRole("menuitem", { name: "Where to stay" }));
    expect(push).toHaveBeenCalledWith("/trips/tuscany-m/map?stays=1");
  });

  it("nothing left to book: no button, the upload link stays", async () => {
    journey = J_("Tuscany");
    const t = J_("Tuscany");
    journey = { ...t, trip: { ...t.trip, booking_checklist: { flights: "booked", car: "skip" } } };
    render(<ToBookSection tripId="tuscany-n" onImport={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("to-book-car").dataset.state).toBe("skip"));
    expect(screen.queryByRole("button", { name: /on Kayak/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Upload a booking" })).toBeTruthy();
    expect(rowOf("flights").textContent).toBe("FlightsMarked booked›");
    // 7 Oct 2026, delight audit: the button's spot says the job is done.
    expect(screen.getByTestId("all-booked").textContent).toBe("✓ Everything’s booked.");
  });

  it("a computer that blocks the second tab: the rest wait as a Next button, one tap each", async () => {
    journey = tuscanyOpen();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(min-width: 768px)" }));
    let n = 0;
    vi.stubGlobal("open", vi.fn(() => (n++ === 0 ? ({} as Window) : null)));
    render(<ToBookSection tripId="tuscany-j" />);
    await flightsReady();
    await userEvent.click(screen.getByRole("button", { name: "Book 3 on Kayak" }));
    expect(push).not.toHaveBeenCalled();
    const next = screen.getByRole("button", { name: "Next: book car on Kayak" });
    vi.stubGlobal("open", vi.fn(() => ({}) as Window));
    await userEvent.click(next);
    expect(push).toHaveBeenCalledWith("/trips/tuscany-j/plan?stays=1");
    expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
  });
});

describe("What did it cost?", () => {
  it("Booked by hand asks; the box starts in the person's home currency, the journey's is the next choice", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-k" />);
    const car = await screen.findByTestId("to-book-car");
    fireEvent.contextMenu(within(car).getByRole("checkbox", { name: /^Car: / }));
    await userEvent.click(within(car).getByRole("menuitem", { name: "Booked" }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: { car: "booked" } });
    const form = await screen.findByTestId("to-book-cost");
    // Amount, currency, Save and Not now wrap at a narrow width (7 Oct 2026, re-audit).
    expect(within(form).getByTestId("to-book-cost-row").className).toContain("flex-wrap");
    // The cursor is already in the amount box (7 Oct 2026, taps audit).
    expect(document.activeElement).toBe(within(form).getByLabelText("What did it cost?"));
    // A Canadian home: CAD first (Kayak's Canadian site quoted it), Italy's EUR next (6 Oct 2026).
    const select = within(form).getByLabelText("Currency") as HTMLSelectElement;
    expect(select.value).toBe("CAD");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["CAD", "EUR", "USD", "GBP"]);
    await userEvent.selectOptions(select, "EUR");
    await userEvent.type(within(form).getByLabelText("What did it cost?"), "1450");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: { car: "booked", costs: { car: { amount: 1450, currency: "EUR" } } } });
    await waitFor(() => expect(rowOf("car").textContent).toBe("CarPaid €1,450›"));
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "Car: €1,450", undo: expect.any(Function) }));
    // The mark is now the green ✓, and the menu offers the cost again.
    fireEvent.contextMenu(within(screen.getByTestId("to-book-car")).getByRole("checkbox", { name: /^Car: booked./ }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Booked", "Not needed", "What did it cost?", "Clear"]);
  });

  it("an American sees US dollars in the box and Kayak's US site on the rows (6 Oct 2026)", async () => {
    journey = J_("Tuscany");
    homeOverride = { home_country: "United States" };
    render(<ToBookSection tripId="tuscany-us" />);
    await waitFor(() => expect(rowOf("car").getAttribute("href")).toBe("https://www.kayak.com/cars/PSA/2027-08-24-14h/2027-09-04-10h?sort=rank_a&fs=carcapacity=pas_7_X"));
    const car = screen.getByTestId("to-book-car");
    fireEvent.contextMenu(within(car).getByRole("checkbox", { name: /^Car: / }));
    await userEvent.click(within(car).getByRole("menuitem", { name: "Booked" }));
    const form = await screen.findByTestId("to-book-cost");
    expect((within(form).getByLabelText("Currency") as HTMLSelectElement).value).toBe("USD");
  });

  it("no home country: the passport decides — British gets pounds and kayak.co.uk", async () => {
    journey = J_("Tuscany");
    homeOverride = { home_country: null, passport_country: "British" };
    render(<ToBookSection tripId="tuscany-uk" />);
    await waitFor(() => expect(rowOf("flights").getAttribute("href")).toContain("https://www.kayak.co.uk/flights/YYZ-PSA,FLR/"));
    const car = screen.getByTestId("to-book-car");
    fireEvent.contextMenu(within(car).getByRole("checkbox", { name: /^Car: / }));
    await userEvent.click(within(car).getByRole("menuitem", { name: "Booked" }));
    expect((within(await screen.findByTestId("to-book-cost")).getByLabelText("Currency") as HTMLSelectElement).value).toBe("GBP");
  });

  it("Not now leaves it Booked with no cost", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-l" />);
    const car = await screen.findByTestId("to-book-car");
    fireEvent.contextMenu(within(car).getByRole("checkbox", { name: /^Car: / }));
    await userEvent.click(within(car).getByRole("menuitem", { name: "Booked" }));
    await userEvent.click(within(await screen.findByTestId("to-book-cost")).getByRole("button", { name: "Not now" }));
    expect(screen.queryByTestId("to-book-cost")).toBeNull();
    expect(queuedUpdate).toHaveBeenCalledTimes(1);
    expect(rowOf("car").textContent).toBe("CarMarked booked›");
  });
});

describe("Not booked yet (6 Oct 2026: it didn't let me clear my stays)", () => {
  it("an automatic tick can be set back to ○, and Clear returns it to automatic", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-q" />);
    const stays = await screen.findByTestId("to-book-stays");
    expect(stays.dataset.state).toBe("booked");
    fireEvent.contextMenu(within(stays).getByRole("checkbox", { name: /^Stays: booked/ }));
    await userEvent.click(within(stays).getByRole("menuitem", { name: "Not booked yet" }));
    await waitFor(() => expect(screen.getByTestId("to-book-stays").dataset.state).toBe("open"));
  });
});

describe("Did you book it? (7 Oct 2026, delight audit, mock approved)", () => {
  /** The person comes back to Roam's tab. */
  const comeBack = async () => {
    const { act } = await import("@testing-library/react");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  };
  beforeEach(() => { window.sessionStorage.clear(); });

  it("Book 2 on Kayak, then back on Roam's tab: the rows that opened Kayak ask, in place of their line", async () => {
    journey = J_("Tuscany");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(min-width: 768px)" }));
    vi.stubGlobal("open", vi.fn(() => ({}) as Window));
    render(<ToBookSection tripId="tuscany-ask" />);
    await flightsReady();
    await userEvent.click(screen.getByRole("button", { name: "Book 2 on Kayak" }));
    // Not before they come back.
    expect(screen.queryByText("Did you book it?")).toBeNull();
    await comeBack();
    const ask = screen.getByTestId("to-book-flights-ask");
    expect(ask.textContent).toBe("FlightsDid you book it?BookedNot yet");
    expect(screen.getByTestId("to-book-car-ask")).toBeTruthy();
    // Stays is booked (the villa): it never asks.
    expect(screen.queryByTestId("to-book-stays-ask")).toBeNull();
    // Kept for a reload of the tab.
    expect(JSON.parse(window.sessionStorage.getItem("roam:bookings-opened:tuscany-ask")!)).toEqual(["flights", "car"]);
  });

  it("a row tapped on its own (a real Kayak link) asks too; Booked writes what the menu's Booked writes and opens the cost", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-ask2" />);
    await flightsReady();
    await userEvent.click(rowOf("car"));
    await comeBack();
    const ask = screen.getByTestId("to-book-car-ask");
    expect(screen.queryByTestId("to-book-flights-ask")).toBeNull();
    // Each answer is 44px to the finger without changing its look (7 Oct 2026, re-audit).
    for (const [name, id] of [["Booked", "ask-booked-target"], ["Not yet", "ask-not-yet-target"]] as const) {
      const button = within(ask).getByRole("button", { name });
      const target = within(ask).getByTestId(id);
      expect(target.parentElement).toBe(button);
      expect(target.getAttribute("aria-hidden")).toBe("true");
      expect(target.className).toContain("-inset-y-[11px]");
      expect(target.className).toContain("-inset-x-1");
      expect(button.className).toContain("relative");
    }
    await userEvent.click(within(ask).getByTestId("ask-booked-target"));
    expect(queuedUpdate).toHaveBeenLastCalledWith("trips", { id: journey.id }, { booking_checklist: { car: "booked" } });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: "Car: booked", undo: expect.any(Function) }));
    await waitFor(() => expect(screen.getByTestId("to-book-car").dataset.state).toBe("booked"));
    const form = await screen.findByTestId("to-book-cost");
    expect(within(form).getByRole("button", { name: "Not now" })).toBeTruthy();
    expect(screen.queryByTestId("to-book-car-ask")).toBeNull();
    expect(window.sessionStorage.getItem("roam:bookings-opened:tuscany-ask2")).toBeNull();
    // Answered: coming back again does not ask again.
    await comeBack();
    expect(screen.queryByText("Did you book it?")).toBeNull();
  });

  it("Not yet clears the question and leaves ○, with no write", async () => {
    journey = J_("Tuscany");
    render(<ToBookSection tripId="tuscany-ask3" />);
    await flightsReady();
    await userEvent.click(rowOf("flights"));
    await comeBack();
    await userEvent.click(within(screen.getByTestId("to-book-flights-ask")).getByRole("button", { name: "Not yet" }));
    expect(screen.queryByTestId("to-book-flights-ask")).toBeNull();
    expect(screen.getByTestId("to-book-flights").dataset.state).toBe("open");
    expect(rowOf("flights").textContent).toBe("FlightsToronto → Pisa · 7 people›");
    expect(queuedUpdate).not.toHaveBeenCalled();
    await comeBack();
    expect(screen.queryByText("Did you book it?")).toBeNull();
  });

  it("a reload keeps it; a row booked meanwhile never asks", async () => {
    const t = J_("Tuscany");
    journey = { ...t, trip: { ...t.trip, booking_checklist: { car: "booked" } } };
    window.sessionStorage.setItem("roam:bookings-opened:tuscany-ask4", JSON.stringify(["flights", "car"]));
    render(<ToBookSection tripId="tuscany-ask4" />);
    await screen.findByTestId("to-book-flights-ask");
    expect(screen.getByTestId("to-book-car").dataset.state).toBe("booked");
    expect(screen.queryByTestId("to-book-car-ask")).toBeNull();
    expect(rowOf("car").textContent).toBe("CarMarked booked›");
  });
});

describe("a row with many bookings (17 Nov 2026)", () => {
  it("ten flights read as one line, and a tap unfolds one line each; a line opens its day", async () => {
    const t = J_("Tuscany");
    const dayIds = (t.days as unknown as { id: string }[]).map((d) => d.id);
    const villa = t.cards.find((c) => (c as { place?: { sub_type?: string } }).place?.sub_type === "hotel") as unknown as Record<string, unknown> & { place: Record<string, unknown> };
    const flights = Array.from({ length: 10 }, (_, i) => ({ ...villa, id: `f${i}`, day_id: dayIds[i], details: { flight_number: `AZ${100 + i}` }, place: { ...villa.place, sub_type: "flight_departure" } }));
    journey = { ...t, cards: [...t.cards, ...flights] } as unknown as J;
    render(<ToBookSection tripId="tuscany-a" onImport={() => {}} />);
    await waitFor(() => expect(rowOf("flights").textContent).toContain("10 flights · 24 Aug – 2 Sep"));
    fireEvent.click(rowOf("flights"));
    const list = screen.getByTestId("to-book-flights-items");
    expect(list.querySelectorAll("button")).toHaveLength(10);
    fireEvent.click(list.querySelectorAll("button")[0]);
    expect(push).toHaveBeenCalledWith(`/trips/tuscany-a/days/${dayIds[0]}`);
  });

  it("Add one yourself is a quiet link under the rows", async () => {
    journey = J_("Tuscany");
    const byHand = vi.fn();
    render(<ToBookSection tripId="tuscany-a" onImport={() => {}} onAddByHand={byHand} />);
    fireEvent.click(await screen.findByText("Add one yourself"));
    expect(byHand).toHaveBeenCalled();
  });
});

describe("while a confirmation is read (27 Nov 2026)", () => {
  it("the upload line says it is reading, and can't be tapped again", async () => {
    journey = tuscanyOpen();
    const onImport = vi.fn();
    render(<ToBookSection tripId={journey.id} onImport={onImport} onAddByHand={vi.fn()} reading readingLabel="Reading 2 bookings…" />);
    const status = await screen.findByTestId("bookings-reading");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("Reading 2 bookings…");
    expect((screen.getByTestId("bookings-upload") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Upload a booking")).toBeNull();
    expect(screen.queryByText("Add one yourself")).toBeNull();
  });

  it("not reading: the upload link as before", async () => {
    journey = tuscanyOpen();
    render(<ToBookSection tripId={journey.id} onImport={vi.fn()} />);
    expect(await screen.findByText("Upload a booking")).toBeTruthy();
    expect(screen.queryByTestId("bookings-reading")).toBeNull();
  });

  // 27 Nov 2026: "easier way to press a button to upload a booking ... vs. at the very bottom";
  // of the mocks, "one button is better".
  it("Upload a booking is one button at the top, above the three rows", async () => {
    journey = tuscanyOpen();
    const onImport = vi.fn();
    render(<ToBookSection tripId={journey.id} onImport={onImport} />);
    const btn = await screen.findByTestId("bookings-upload");
    const firstRow = screen.getByTestId("to-book-flights");
    expect(btn.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Upload/ })).toHaveLength(1);
    fireEvent.click(btn);
    expect(onImport).toHaveBeenCalledTimes(1);
  });
});

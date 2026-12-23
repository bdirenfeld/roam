// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

/**
 * Budget, rendered. Until 23 Sep 2026 it had a Save button, and closing with
 * × threw every edit away without a word. It now saves as you go.
 */

const upserts: Record<string, unknown>[] = [];
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "u1" } } } }) },
    from: () => ({ upsert: (row: Record<string, unknown>) => { upserts.push(row); return Promise.resolve({ error: null }); } }),
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@phosphor-icons/react", () => {
  const G = () => null;
  return { CaretRight: G, Check: G, X: G };
});
const toasts: { message: string; undo?: () => void }[] = [];
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: (t: { message: string; undo?: () => void }) => { toasts.push(t); } }) }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedUpdate: vi.fn(() => Promise.resolve({ error: null })) }));

import EstimateClient from "./EstimateClient";
import { defaultAssumptions } from "@/lib/budget/model";

beforeEach(() => { upserts.length = 0; toasts.length = 0; vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function open(onDismiss = vi.fn()) {
  render(
    <EstimateClient
      tripId="t1" tripTitle="Tuscany" initialAssumptions={defaultAssumptions(7, 11)} initialBasis={{}}
      uncostedExcursions={0} rolledExcursionCount={0} fxToCad={1.5} fxSource="live" cardCurrency="EUR"
      excursionItems={[]} excursionFree={0} dateRange="Aug 24 – Sep 4" distanceKm={6800} peak={false}
      variant="overlay" onDismiss={onDismiss}
    />,
  );
  return onDismiss;
}

function openAdditional() {
  fireEvent.click(screen.getByText("Additional"));
}

describe("Budget saves as you go", () => {
  it("contingency is its own row: a tap opens None, 5% and 10%, and choosing one closes it", async () => {
    open();
    expect(screen.queryByText("Paid with points")).toBeNull();
    fireEvent.click(screen.getByText("Contingency"));
    expect(screen.getByRole("button", { name: "10%" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "5%" }));
    expect(screen.queryByRole("button", { name: "None" })).toBeNull();
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(upserts.at(-1)!.assumptions).toMatchObject({ contingencyPct: 5 });
  });

  it("folds the split rows under Sharing, with labels that fit a phone", () => {
    open();
    expect(screen.queryByLabelText("Travellers in the other household")).toBeNull();
    fireEvent.click(screen.getByText("Sharing"));
    expect(screen.getByLabelText("Travellers in the other household")).toBeTruthy();
    expect(screen.getByText("Other travellers")).toBeTruthy();
  });

  it("has no Save button and no explainer line (6 Oct 2026); the total shows once", () => {
    open();
    expect(screen.queryByRole("button", { name: /^Save$/ })).toBeNull();
    expect(screen.queryByText("Changes save as you type.")).toBeNull();
    expect(screen.queryByText("Total", { exact: true })).toBeNull();
  });

  it("writes a change a moment after typing stops", async () => {
    open();
    fireEvent.click(screen.getByText("Standard"));
    fireEvent.change(screen.getByLabelText("Flights unit cost"), { target: { value: "12" } });
    expect(upserts).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(upserts).toHaveLength(1);
    expect(upserts[0].assumptions).toMatchObject({ flightPerPerson: 12 });
  });

  it("closing straight away still saves the change", async () => {
    const done = open();
    fireEvent.click(screen.getByText("Standard"));
    fireEvent.change(screen.getByLabelText("Flights unit cost"), { target: { value: "15" } });
    await act(async () => { fireEvent.click(screen.getByLabelText("Close")); });
    expect(upserts).toHaveLength(1);
    expect(done).toHaveBeenCalled();
  });

  it("closing with nothing changed writes nothing", async () => {
    const done = open();
    await act(async () => { fireEvent.click(screen.getByLabelText("Close")); });
    expect(upserts).toHaveLength(0);
    expect(done).toHaveBeenCalled();
  });
});

describe("Budget uses real numbers (6 Oct 2026)", () => {
  const villa = { flights: [], stays: [{ amount: 9800, currency: "EUR" }], car: [], nightsPaid: 11, nights: 11 };
  const show = (bookedSpend?: typeof villa, a = defaultAssumptions(7, 11)) => render(
    <EstimateClient
      tripId="t1" tripTitle="Tuscany" initialAssumptions={a} initialBasis={{}}
      uncostedExcursions={0} rolledExcursionCount={0} fxToCad={1.5} fxSource="live" cardCurrency="EUR"
      excursionItems={[]} excursionFree={0} dateRange="Aug 24 – Sep 4" distanceKm={6800} peak={false}
      bookedSpend={bookedSpend} variant="overlay" onDismiss={vi.fn()}
    />,
  );

  it("the villa paid in euros is the Accommodation line, marked Booked, with nothing to type", () => {
    show(villa, { ...defaultAssumptions(7, 11), flightPerPerson: 1200 });
    // 9,800 € × 1.5 = $14,700 paid; flights 7 × $1,200 = $8,400 + 10% contingency still estimated.
    expect(screen.getByTestId("budget-total").textContent).toBe("$23,940");
    fireEvent.click(screen.getByText("Standard"));
    expect(screen.getByText("Booked")).toBeTruthy();
    expect(screen.queryByLabelText("Accommodation unit cost")).toBeNull();
    expect(screen.getByLabelText("Flights unit cost")).toBeTruthy();
  });

  it("partly booked stays keep the nightly rate for the open nights", () => {
    show({ ...villa, nightsPaid: 7 }, { ...defaultAssumptions(7, 11), nightlyRate: 500 });
    fireEvent.click(screen.getByText("Standard"));
    expect(screen.getByText("7 of 11 nights")).toBeTruthy();
    expect(screen.getByLabelText("Accommodation unit cost")).toBeTruthy();
    expect(screen.queryByLabelText("Accommodation nights")).toBeNull();
    // $14,700 paid; 4 open nights × $500 = $2,000 + $200 contingency.
    expect(screen.getByTestId("budget-total").textContent).toBe("$16,900");
  });

  it("nothing paid: nothing says Booked", () => {
    show();
    fireEvent.click(screen.getByText("Standard"));
    expect(screen.queryByText("Booked")).toBeNull();
  });
});

// The budget is in the person's own currency (6 Oct 2026): home country,
// then passport, then CAD — read by lib/budget/load and handed in here.
describe("Budget in the person's home currency", () => {
  const paid = { flights: [{ amount: 1000, currency: "USD" }], stays: [], car: [], nightsPaid: 0, nights: 11 };
  const show = (homeCurrency: string | undefined, cardCurrency = "EUR") => render(
    <EstimateClient
      tripId="t1" tripTitle="Tuscany" initialAssumptions={defaultAssumptions(7, 11)} initialBasis={{ flights: "6,800 km" }}
      uncostedExcursions={0} rolledExcursionCount={0} fxToCad={1.16} fxSource="live" cardCurrency={cardCurrency}
      homeCurrency={homeCurrency}
      excursionItems={[]} excursionFree={0} dateRange="Aug 24 – Sep 4" distanceKm={6800} peak={false}
      bookedSpend={paid} variant="overlay" onDismiss={vi.fn()}
    />,
  );

  it("a US person: US dollars paid count as they are, and the rate reads dollars per euro", () => {
    show("USD");
    expect(screen.getByTestId("budget-total").textContent).toBe("$1,000");
    fireEvent.click(screen.getByText("Budget assumptions"));
    expect(screen.getByText(/dollars per euro, today's rate/)).toBeTruthy();
  });

  it("a British person: pounds, written £", () => {
    show("GBP");
    // 1,000 US$ through the reference table into pounds: 1000 × 1.379 / 1.865 ≈ £739.
    expect(screen.getByTestId("budget-total").textContent).toBe("£739");
    fireEvent.click(screen.getByText("Budget assumptions"));
    expect(screen.getByText(/pounds per euro, today's rate/)).toBeTruthy();
  });

  it("no rate row when the journey is priced in the person's own currency", () => {
    show("USD", "USD");
    fireEvent.click(screen.getByText("Budget assumptions"));
    expect(screen.queryByLabelText("Exchange rate to the dollar")).toBeNull();
  });

  it("left out, it is CAD as before: US dollars go through the table", () => {
    show(undefined);
    expect(screen.getByTestId("budget-total").textContent).toBe("$1,379");
  });
});

// Suggestions and typed rates in the person's own money (7 Oct 2026).
describe("Budget from this journey, outside Canada", () => {
  const show = (homeCurrency?: string, cadToHome?: number, originLabel?: string) => render(
    <EstimateClient
      tripId="t1" tripTitle="Paris" initialAssumptions={defaultAssumptions(4, 7)} initialBasis={{}}
      uncostedExcursions={0} rolledExcursionCount={0} fxToCad={1.1} fxSource="live" cardCurrency="EUR"
      homeCurrency={homeCurrency} cadToHome={cadToHome} originLabel={originLabel}
      excursionItems={[]} excursionFree={0} dateRange="May 1 – 8" distanceKm={6500} peak={false}
      variant="overlay" onDismiss={vi.fn()}
    />,
  );
  const suggested = async () => {
    fireEvent.click(screen.getByText("Budget from this journey"));
    await act(async () => { vi.advanceTimersByTime(800); });
    return upserts[upserts.length - 1];
  };

  it("an American gets US-dollar prices and the basis says where from", async () => {
    show("USD", 0.725, "New York");
    const row = await suggested();
    const a = row.assumptions as { groceriesPerDay: number; flightPerPerson: number; fxBase: string };
    expect(a.groceriesPerDay).toBe(60);
    expect(a.flightPerPerson).toBe(760);
    expect((row.basis as Record<string, string>).flights).toBe("6,500 km from New York · long-haul");
    expect((row.basis as Record<string, string>).groceries).toBe("$16 per person per day × 4");
  });

  it("a Briton's basis is in pounds", async () => {
    show("GBP", 0.536, "London");
    const row = await suggested();
    expect((row.basis as Record<string, string>).restaurants).toBe("£31 a head × 4");
  });

  it("a Canadian, or nothing said, gets the same figures as before", async () => {
    show();
    const row = await suggested();
    const a = row.assumptions as { groceriesPerDay: number; flightPerPerson: number };
    expect(a.groceriesPerDay).toBe(90);
    expect(a.flightPerPerson).toBe(1050);
    expect((row.basis as Record<string, string>).flights).toBe("6,500 km from Toronto · long-haul");
  });

  it("a typed rate is saved with the currency it is in", async () => {
    show("USD", 0.725, "New York");
    await suggested(); // a suggestion gives the assumptions a basis
    fireEvent.click(screen.getByText("Budget assumptions"));
    fireEvent.change(screen.getByLabelText("Exchange rate to the dollar"), { target: { value: "1.09" } });
    await act(async () => { vi.advanceTimersByTime(800); });
    const row = upserts[upserts.length - 1];
    expect(row.fx_to_cad).toBe(1.09);
    expect(row.assumptions).toMatchObject({ fxTyped: true, fxBase: "USD" });
  });
});

// 13 Oct 2026 (Brennan): Car hire in Standard with a tick; Food folds over
// Restaurants and Groceries; your own lines under Additional.
describe("Budget layout, 13 Oct 2026", () => {
  it("shows Car hire in Standard, and Food folded over its two rows", () => {
    open();
    fireEvent.click(screen.getByText("Standard"));
    expect(screen.getByLabelText("Car hire unit cost")).toBeTruthy();
    expect(screen.getByText("Food")).toBeTruthy();
    expect(screen.queryByLabelText("Restaurants unit cost")).toBeNull();
    fireEvent.click(screen.getByText("Food"));
    expect(screen.getByLabelText("Restaurants unit cost")).toBeTruthy();
    expect(screen.getByLabelText("Groceries unit cost")).toBeTruthy();
    fireEvent.click(screen.getByText("Food"));
    expect(screen.queryByLabelText("Groceries unit cost")).toBeNull();
  });

  it("has no Gifts or Tourist tax, and adds, names, prices and saves a cost of your own", async () => {
    open();
    openAdditional();
    expect(screen.queryByText("Gifts")).toBeNull();
    expect(screen.queryByText("Tourist tax")).toBeNull();
    fireEvent.click(screen.getByText("+ Add a cost"));
    fireEvent.change(screen.getByLabelText("Cost name"), { target: { value: "Ski passes" } });
    fireEvent.change(screen.getByLabelText("Ski passes amount"), { target: { value: "1200" } });
    await act(async () => { vi.advanceTimersByTime(800); });
    const saved = upserts.at(-1)!.assumptions as { customLines: { label: string; amount: number }[] };
    expect(saved.customLines).toEqual([expect.objectContaining({ label: "Ski passes", amount: 1200 })]);
    fireEvent.click(screen.getByLabelText("Remove Ski passes"));
    expect(screen.queryByLabelText("Cost name")).toBeNull();
  });
});

// 22 Dec 2026 (Brennan): one box, no ticks, numbers typed over where they stand.
describe("Budget, simpler", () => {
  const x = (n: number, amount: number | null, more = {}) => ({ cardId: `c${n}`, title: `Place ${n}`, amount, currency: "", per: "person" as const, people: 2, totalCad: 0, details: {}, confirmed: false, fromTicket: false, found: null, ...more });
  const show = (over: Record<string, unknown> = {}, a = {}) => render(
    <EstimateClient
      tripId="t1" tripTitle="Tuscany" initialAssumptions={{ ...defaultAssumptions(2, 4), contingencyPct: 0, ...a }} initialBasis={{}}
      uncostedExcursions={0} rolledExcursionCount={0} fxToCad={1.5} fxSource="live" cardCurrency="EUR"
      excursionItems={[]} excursionFree={0} distanceKm={6800} peak={false} variant="overlay" onDismiss={vi.fn()} {...over}
    />,
  );
  const total = () => screen.getByTestId("budget-total").textContent;
  const type = (label: string, value: string) => { const i = screen.getByLabelText(label); fireEvent.focus(i); fireEvent.change(i, { target: { value } }); fireEvent.blur(i); };

  it("the journey's name is by the word Budget", () => {
    show();
    expect(screen.getByRole("heading").textContent).toBe("Budget Tuscany");
  });

  it("0 takes the car off, a price brings it back; a tap that types nothing changes nothing", async () => {
    show({}, { carDayRate: 100 });
    fireEvent.click(screen.getByText("Standard"));
    expect(total()).toBe("$400");
    const car = screen.getByLabelText("Car hire unit cost") as HTMLInputElement;
    fireEvent.focus(car);
    expect(car.value).toBe("");
    expect(car.placeholder).toBe("100");
    fireEvent.blur(car);
    expect(total()).toBe("$400");
    type("Car hire unit cost", "0");
    expect(total()).toBe("$0");
    type("Car hire unit cost", "50");
    expect(total()).toBe("$200");
  });

  it("Budget from this journey leaves a typed 0 alone and fills the rest", async () => {
    show();
    fireEvent.click(screen.getByText("Standard"));
    type("Flights unit cost", "0");
    fireEvent.click(screen.getByText("Budget from this journey"));
    await act(async () => { vi.advanceTimersByTime(800); });
    const a = upserts.at(-1)!.assumptions as { flightPerPerson: number; nightlyRate: number };
    expect(a.flightPerPerson).toBe(0);
    expect(a.nightlyRate).toBeGreaterThan(0);
  });

  it("Clear all prices can be undone", () => {
    show({}, { carDayRate: 100 });
    fireEvent.click(screen.getByText("Clear all prices"));
    expect(total()).toBe("$0");
    act(() => toasts.at(-1)!.undo!());
    expect(total()).toBe("$400");
  });

  it("dog boarding shows only for someone who boards a dog", () => {
    show();
    openAdditional();
    expect(screen.queryByText("Dog boarding")).toBeNull();
    cleanup();
    show({ dogOwner: true });
    openAdditional();
    expect(screen.getByText("Dog boarding")).toBeTruthy();
  });

  it("excursions open in place: six dearest first, the rest a tap away, and a new price moves the total", async () => {
    const items = [x(1, 5), x(2, 80, { confirmed: true }), x(3, 0), x(4, null), x(5, 10), x(6, 20), x(7, 30, { found: { kind: "guess", url: null, note: null } }), x(8, 40)];
    show({ excursionItems: items }, { excursionsTotal: 185 * 2 * 1.5 });
    fireEvent.click(screen.getByText("Standard"));
    fireEvent.click(screen.getByText("Excursions"));
    const names = () => screen.getAllByText(/^Place \d$/).map((e) => e.textContent);
    expect(names()).toEqual(["Place 2", "Place 8", "Place 7", "Place 6", "Place 5", "Place 1"]);
    expect(screen.getByText("Booked")).toBeTruthy();
    fireEvent.click(screen.getByText("Show all 8"));
    expect(names()).toHaveLength(8);
    expect(screen.getByText("Free")).toBeTruthy();
    expect(total()).toBe("$555");
    await act(async () => { type("Place 5 cost each", "20"); });
    expect(total()).toBe("$585");
    expect(names()[4]).toBe("Place 5");
  });
});

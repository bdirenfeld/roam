"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CaretRight, Check, X } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { ExcursionItem } from "@/lib/budget/load";
import { bookedInHome, type BookedSpend } from "@/lib/budget/booked";
import { queuedUpdate } from "@/lib/offline/queuedWrite";
import { SYMBOL, homeSymbol, unitName } from "@/lib/budget/currency";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { useToast } from "@/components/ui/Toast";
import { useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";
import {
  blankPrices,
  compute,
  suggest,
  withPrice,
  type Assumptions,
  type EstimateLine,
  type PriceKey,
} from "@/lib/budget/model";

/** Assumption key → line key, for the rows a suggestion can fill. */
const FILLS: [PriceKey, string][] = [
  ["flightPerPerson", "flights"],
  ["nightlyRate", "accommodation"],
  ["groceriesPerDay", "groceries"],
  ["perMealOut", "restaurants"],
  ["carDayRate", "car"],
  ["dogNightlyRate", "dog"],
];

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
const SOFT = "rgba(26,26,46,0.55)";
const SIENNA = "#B0541F";
const GREEN = "#1D7A55";

/** Excursions show this many until "Show all". */
const FIRST = 6;

/** Home money, in the person's own sign ("$", "£", "€"; 6 Oct 2026). */
const money = (n: number, sym = "$") =>
  (n < 0 ? "−" : "") + sym + Math.abs(Math.round(n)).toLocaleString("en-CA", { maximumFractionDigits: 0 });

/**
 * The rows live at module scope on purpose. Defined inside the component body
 * they were a NEW component type on every render, so React remounted the
 * subtree for each keystroke and typing one digit threw you out of the cell.
 */

/**
 * A number you type over where it stands (22 Dec 2026, Brennan: the white
 * pills were "a weird small odd snapped bubble"). A tap empties it with the old
 * figure still showing faintly; leaving it empty changes nothing.
 */
function Num({ value, onValue, onDone, label, blank = "0", zero = false }: {
  value: number | null;
  /** Each keystroke. `typed` is false when the old figure is put back. */
  onValue: (v: number, typed: boolean) => void;
  /** Leaving the field with something typed. */
  onDone?: (raw: string) => void;
  label: string;
  /** What an unpriced field shows. */
  blank?: string;
  /** 0 is an answer here, not a blank. */
  zero?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const was = useRef<number | null>(null);
  const resting = value == null || (value === 0 && !zero) ? "" : String(value);
  const before = was.current == null || (was.current === 0 && !zero) ? blank : String(was.current);
  const shown = text ?? resting;
  const hint = text == null ? blank : before;
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      value={shown}
      placeholder={hint}
      onFocus={() => { was.current = value; setText(""); }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.]/g, "");
        setText(raw);
        const v = Number(raw);
        if (raw === "") { if (was.current != null) onValue(was.current, false); }
        else if (!Number.isNaN(v)) onValue(v, true);
      }}
      onBlur={() => {
        if (text && !Number.isNaN(Number(text))) onDone?.(text);
        setText(null);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      // As wide as what is in it: the browser measures where it can, else counted in digits.
      className="relative w-[var(--w)] [field-sizing:content] supports-[field-sizing:content]:w-auto min-w-[20px] bg-transparent outline-none px-1.5 -mx-1.5 py-3.5 -my-3.5 placeholder:text-[rgba(26,26,46,0.5)]"
      style={{ "--w": `calc(${Math.max(1, (shown || hint).length)}ch + 14px)`, color: INK, caretColor: SIENNA } as React.CSSProperties}
    />
  );
}

const Booked = ({ children = "Booked" }: { children?: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1" style={{ color: GREEN }}>
    <Check size={11} weight="bold" aria-hidden /> {children}
  </span>
);

const Caret = ({ open }: { open: boolean }) => (
  <CaretRight size={12} weight="bold" color={SOFT} aria-hidden
    style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 140ms" }} />
);

/** One line: the name, its small grey math under it, the price on the right. */
function Line({ name, math, amount, off = false, light = false, wrap = false }: {
  name: React.ReactNode;
  math?: React.ReactNode;
  amount: React.ReactNode;
  /** Not needed: greyed, and off the total. */
  off?: boolean;
  /** A line folded under another line (Restaurants under Food). */
  light?: boolean;
  /** Long names take two lines (excursions). */
  wrap?: boolean;
}) {
  const dim = off ? SOFT : INK;
  return (
    <div
      className="flex items-center min-h-[56px] py-1.5 pl-10 pr-[15px] text-[15px] transition-colors focus-within:bg-[#F7F7F9]"
      // Anywhere on the line puts the cursor in its price.
      onClick={(e) => { if (!(e.target as HTMLElement).closest("input,button,a")) e.currentTarget.querySelector("input")?.focus(); }}
    >
      <div className={`flex-1 min-w-0 pr-3 ${light ? "" : "font-medium"}`} style={{ color: dim }}>
        <div className={wrap ? "leading-tight" : "truncate"}>{name}</div>
        {math && <div className="text-[13px] leading-[18px] font-normal whitespace-nowrap" style={{ color: CAPTION }}>{math}</div>}
      </div>
      <div className={`shrink-0 whitespace-nowrap text-right ${light ? "" : "font-medium"}`} style={{ color: dim }}>{amount}</div>
    </div>
  );
}

/** A row that opens in place. `inner` is one inside a section (Food, Excursions). */
function Fold({ label, note, amount, open, onToggle, walk, inner = false }: {
  label: string;
  note?: string;
  amount: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  /** What a walkthrough points at (lib/onboarding/walkthroughs.ts). */
  walk?: string;
  inner?: boolean;
}) {
  return (
    <button
      type="button" onClick={onToggle} aria-expanded={open} data-walk={walk}
      className={`w-full flex items-center text-left pl-3 pr-[15px] text-[15px] ${inner ? "min-h-[56px] font-medium" : "min-h-[46px]"}`}
      style={{ color: INK }}
    >
      <span className="w-6 mr-1 shrink-0 flex justify-center"><Caret open={open} /></span>
      <span className={`flex-1 min-w-0 truncate ${inner ? "" : "font-semibold"}`}>
        {label}
        {note && <span className="ml-1.5 text-[14px] font-normal" style={{ color: CAPTION }}>{note}</span>}
      </span>
      <span className="shrink-0 font-medium">{amount}</span>
    </button>
  );
}

/** A priced line: "$900 × 7 people" typed over in place, or ✓ Booked. 0 means not needed. */
function PriceLine({ line, sym, onPrice, onCount, notNeeded }: {
  line: EstimateLine;
  sym: string;
  onPrice: (v: number, typed: boolean) => void;
  onCount: (v: number) => void;
  notNeeded: boolean;
}) {
  const paid = line.booked != null;
  const allPaid = paid && line.booked === line.amount;
  const off = !line.enabled || notNeeded;
  // Nothing typed yet reads as a dash, not as free.
  const unset = !off && line.unit === 0 && !paid;
  const price = <>{sym}<Num value={off ? 0 : line.unit} onValue={onPrice} label={`${line.label} unit cost`} /></>;
  return (
    <Line
      name={line.label}
      off={off && !paid}
      light={line.parent != null}
      amount={unset ? "—" : off && !paid ? money(0, sym) : money(line.amount, sym)}
      math={allPaid ? <Booked /> : paid ? (
        <><Booked>{line.bookedNote?.replace("Booked · ", "")}</Booked> · {price} × {line.count}</>
      ) : (
        <>{price} × <Num value={line.count} zero onValue={onCount} label={`${line.label} ${line.countLabel}`} /> {line.countLabel}</>
      )}
    />
  );
}

interface Props {
  tripId: string;
  tripTitle: string;
  initialAssumptions: Assumptions;
  initialBasis: Record<string, string>;
  uncostedExcursions: number;
  rolledExcursionCount: number;
  /** The rate card costs convert at; editable under "Budget assumptions". */
  fxToCad: number;
  fxSource: "typed" | "live" | "reference" | "fallback";
  fxReferenceMonth?: string;
  cardCurrency: string;
  /** The person's own currency (users.home_country, then passport, then CAD). */
  homeCurrency?: string;
  /** Home units per Canadian dollar, for the suggested prices (7 Oct 2026). 1 when left out. */
  cadToHome?: number;
  /** Where distances are measured from ("London"); Toronto when left out. */
  originLabel?: string;
  everSaved?: boolean;
  /** The priced activity cards, for the Excursions breakdown table. */
  excursionItems: ExcursionItem[];
  excursionFree: number;
  /** This person has boarded a dog on some journey (lib/budget/load); nobody else sees the line. */
  dogOwner?: boolean;
  dateRange?: string;
  distanceKm: number;
  peak: boolean;
  /** A cruise: the fare replaces the hotel, no groceries, car or tourist tax. */
  cruise?: boolean;
  /** What was paid for flights, stays and the car, in its own currencies. */
  bookedSpend?: BookedSpend;
  /** "page" is the standalone route; "overlay" hands the frame to the host. */
  variant?: "page" | "overlay";
  /** Close, when hosted in an overlay. Defaults to router.back(). */
  onDismiss?: () => void;
}

export default function EstimateClient({
  tripId,
  tripTitle,
  initialAssumptions,
  initialBasis,
  fxToCad,
  fxSource,
  fxReferenceMonth,
  cardCurrency,
  homeCurrency = "CAD",
  cadToHome = 1,
  originLabel = "Toronto",
  everSaved = false,
  excursionItems,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  excursionFree: _excursionFree,
  dogOwner = false,
  cruise = false,
  bookedSpend,
  distanceKm,
  peak,
  variant = "page",
  onDismiss,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  useWalkthrough("budget", { ready: true, used: everSaved });
  const [a, setA] = useState<Assumptions>(initialAssumptions);
  const [basis, setBasis] = useState<Record<string, string>>(initialBasis);
  const [prev, setPrev] = useState<{
    a: Assumptions;
    basis: Record<string, string>;
  } | null>(null);
  const [why, setWhy] = useState(false);
  // Every section opens folded (Brennan, 15 Sept 2026: "the budget should open with all fields collapsed").
  const [open, setOpen] = useState({ standard: false, additional: false, contingency: false, sharing: false, food: false, excursions: false, all: false });
  // Saves as you go (audit, 23 Sep 2026). There was a Save button, and
  // closing with × threw every change away without a word — the only screen
  // in Roam that worked that way. Every edit now writes itself a moment after
  // it stops, and closing sends anything still waiting.
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // The exchange rate, and whether the Excursions figure was typed by hand.
  // Saved untouched, the line is saved as 0 — which the loader reads as
  // "nothing typed", so the cards' sum keeps flowing through on every open
  // (and follows a new rate). Typed, the figure is kept and wins.
  const [fx, setFx] = useState<number>(fxToCad);
  // A rate is saved only if you typed it; otherwise the market rate of the
  // day applies on every open.
  const [fxTyped, setFxTyped] = useState(fxSource === "typed");
  const sym = (c: string) => SYMBOL[c || cardCurrency] ?? "";
  const hs = homeSymbol(homeCurrency);
  const cad = (n: number) => money(n, hs);
  const perUnit = `${unitName(homeCurrency)} per ${cardCurrency === "EUR" ? "euro" : cardCurrency}`;
  // The breakdown rows, editable: a cost typed here writes to the card and
  // the line follows (unless you typed the line yourself).
  const [items, setItems] = useState<ExcursionItem[]>(excursionItems);
  // With no activities on the days, a saved figure is one you typed.
  const [excursionsTyped, setExcursionsTyped] = useState(excursionItems.length === 0 && initialAssumptions.excursionsTotal !== 0);
  const rowTotal = useCallback((x: ExcursionItem, rate: number) => {
    if (x.amount == null) return 0;
    const base = x.per === "person" ? x.amount * x.people : x.amount;
    return x.currency === homeCurrency ? base : base * rate;
  }, [homeCurrency]);
  /** The Excursions line is its cards' sum, at the rate in use, unless a figure was typed on it. */
  const follow = (rows: ExcursionItem[], rate: number) => {
    if (excursionsTyped) return;
    const next = Math.round(rows.reduce((s, x) => s + rowTotal(x, rate), 0));
    setA((p) => (p.excursionsTotal === next ? p : { ...p, excursionsTotal: next }));
  };
  const setItem = (cardId: string, patch: Partial<Pick<ExcursionItem, "amount" | "people">>) => {
    const next = items.map((x) => (x.cardId === cardId ? { ...x, ...patch } : x));
    setItems(next);
    follow(next, fx);
    setPrev(null);
  };
  const setRate = (rate: number, typed: boolean) => {
    setFx(rate);
    setFxTyped(typed);
    follow(items, rate);
  };
  // Most expensive first, worked out when the list opens: a row never jumps while you type in it.
  const [order, setOrder] = useState<string[]>([]);
  const sortItems = (rows: ExcursionItem[]) =>
    setOrder([...rows].sort((x, y) => (y.amount == null ? -1 : rowTotal(y, fx)) - (x.amount == null ? -1 : rowTotal(x, fx))).map((x) => x.cardId));
  // Who pays on this card. Written to details.cost_people; the loader reads
  // it back as the row's headcount and rolls the line at that count.
  const saveItemPeople = async (cardId: string, raw: string) => {
    const people = raw.trim() === "" ? 0 : Math.max(0, Math.floor(Number(raw)));
    if (Number.isNaN(people)) return;
    const found = items.find((i) => i.cardId === cardId);
    if (!found) return;
    const x: ExcursionItem = { ...found, people };
    const details: Record<string, unknown> = { ...x.details, cost_people: people };
    const { error } = await queuedUpdate("cards", { id: cardId }, { details });
    if (error) { toast({ message: "Couldn't save that. Try again." }); return; }
    setItems((prev) => prev.map((i) => (i.cardId === cardId ? { ...i, people, details } : i)));
    if (!excursionsTyped) {
      const next = Math.round(items.reduce((sum, i) => sum + rowTotal(i.cardId === cardId ? x : i, fx), 0));
      setA((prev) => ({ ...prev, excursionsTotal: next }));
    }
  };
  // Takes the value from the field itself, not from state: a blur that lands
  // in the same tick as the last keystroke would otherwise read the old row.
  const saveItemAmount = async (cardId: string, raw: string) => {
    const typed = raw.trim() === "" ? null : Number(raw);
    if (typed !== null && Number.isNaN(typed)) return;
    const found = items.find((i) => i.cardId === cardId);
    if (!found) return;
    const x: ExcursionItem = { ...found, amount: typed };
    const details: Record<string, unknown> = { ...x.details };
    const budget = (details.budget ?? null) as Record<string, unknown> | null;
    if (x.amount == null) {
      delete details.cost_per_person;
      delete details.budget;
    } else {
      details.cost_per_person = x.amount;
      if (budget) details.budget = { ...budget, amount: x.amount };
    }
    const { error } = await queuedUpdate("cards", { id: cardId }, { details });
    if (error) { toast({ message: "Couldn't save that cost. Try again." }); return; }
    setItems((prev) => prev.map((i) => (i.cardId === cardId ? { ...i, details } : i)));
    // The line follows the cards unless a figure was typed on it.
    if (!excursionsTyped) {
      const next = Math.round(items.reduce((sum, i) => sum + rowTotal(i.cardId === cardId ? x : i, fx), 0));
      setA((prev) => ({ ...prev, excursionsTotal: next }));
    }
  };

  const est = useMemo(
    () =>
      compute(a, {
        uncostedExcursions: items.filter((x) => x.amount == null).length,
        rolledExcursionCount: items.filter((x) => x.amount != null).length,
        cruise,
        // Converted at the screen's own rate, so typing a rate moves it too.
        booked: bookedInHome(bookedSpend, cardCurrency, fx, homeCurrency),
      }),
    [a, items, cruise, bookedSpend, cardCurrency, fx, homeCurrency],
  );

  const setNum = useCallback((key: keyof Assumptions, raw: string) => {
    const v = raw === "" ? 0 : Number(raw);
    if (Number.isNaN(v)) return;
    if (key === "excursionsTotal") setExcursionsTyped(true);
    // A typed count of nights is kept; otherwise the nights follow the stays (lib/budget/stayNights).
    setA((p) => ({ ...p, [key]: v, ...(key === "nights" ? { nightsTyped: true } : {}) }));
    setPrev(null); // editing by hand ends the undo window
  }, []);

  // 0 typed means not needed, and stays out of a suggestion (22 Dec 2026).
  const setPrice = (key: PriceKey, v: number, typed: boolean) => {
    setA((p) => withPrice(p, key, v, typed));
    setPrev(null);
  };

  const blanks = blankPrices(a);
  const emptyKeys = FILLS.filter(([k]) => blanks.includes(k));
  const blankRows = items.filter((x) => x.amount == null).length;
  const [finding, setFinding] = useState(false);

  // The blanks in the excursions table get looked up as part of the same
  // tap — the venue's own price where it can be found, a guess where not.
  // Answers are written to the cards by the route; here the rows follow.
  const findPrices = async () => {
    if (blankRows === 0 || finding) return;
    setFinding(true);
    try {
      const res = await fetch("/api/estimate/find-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { items: found, remaining = 0 } = (await res.json()) as { items: { cardId: string; amount: number | null; kind: "found" | "guess"; url: string | null; note: string | null }[]; remaining?: number };
      const byId = new Map(found.filter((f) => f.amount != null).map((f) => [f.cardId, f]));
      if (byId.size === 0) { toast({ message: "Couldn't find a price for those." }); return; }
      let next: ExcursionItem[] = [];
      setItems((prev) => {
        next = prev.map((i) => {
          const f = byId.get(i.cardId);
          if (!f) return i;
          const details = { ...i.details, cost_per_person: f.amount, cost_source: { kind: f.kind, url: f.url, note: f.note } };
          return { ...i, amount: f.amount, per: "person" as const, details, found: { kind: f.kind, url: f.url, note: f.note } };
        });
        return next;
      });
      sortItems(items.map((i) => { const f = byId.get(i.cardId); return f ? { ...i, amount: f.amount, per: "person" as const } : i; }));
      // The line follows the rows unless a figure was typed on it.
      if (!excursionsTyped) {
        const rows = items.map((i) => { const f = byId.get(i.cardId); return f ? { ...i, amount: f.amount, per: "person" as const } : i; });
        setA((prev) => ({ ...prev, excursionsTotal: Math.round(rows.reduce((sum, i) => sum + rowTotal(i, fx), 0)) }));
      }
      setBasis((prev) => (prev.excursions ? prev : { ...prev, excursions: "Looked up by the app; each row says where its figure came from." }));
      const foundN = found.filter((f) => f.amount != null && f.kind === "found").length;
      const guessN = byId.size - foundN;
      toast({ message: `${byId.size} ${byId.size === 1 ? "price" : "prices"} added${foundN ? `, ${foundN} found online` : ""}${guessN ? `, ${guessN} ${guessN === 1 ? "guess" : "guesses"}` : ""}.${remaining > 0 ? ` ${remaining} still to look up — tap Budget again.` : ""}` });
    } catch {
      toast({ message: "Couldn't look prices up just now. Try again." });
    } finally {
      setFinding(false);
    }
  };

  // What the excursions table adds up to, at today's rate. "Clear all prices"
  // and "Estimate" both take the line from here: the cards keep their costs
  // through a clear, and a suggestion has nothing of its own to say about
  // excursions (the line went blank until a reload before this — Brennan,
  // Sep 2026).
  const rowsTotal = () => Math.round(items.reduce((sum, i) => sum + rowTotal(i, fx), 0));

  const runSuggest = () => {
    void findPrices();
    const s = suggest(a, { distanceKm, peak, cruise, home: homeCurrency, cadToHome, from: originLabel });
    const next = { ...a };
    if (distanceKm < 80) { next.carEnabled = false; next.dogEnabled = false; }
    if (!excursionsTyped) next.excursionsTotal = rowsTotal();
    const added: Record<string, string> = {};
    for (const [key, lineKey] of emptyKeys) {
      const v = s.values[key];
      if (typeof v === "number") {
        (next[key] as number) = v;
        added[lineKey] = s.basis[lineKey];
      }
    }
    setPrev({ a, basis });
    setA(next);
    setBasis({ ...basis, ...added });
  };

  // Clear every price at once, counts untouched. Without this, blanking the
  // sheet on a phone meant tapping into each field and backspacing — Brennan,
  // Sep 2026. Zero is how the model spells "blank" (the field renders empty
  // at 0), and it goes through the same undo window as a suggestion.
  const filledKeys = FILLS.filter(([k]) => a[k] !== 0);
  const runClear = () => {
    const next = { ...a };
    for (const [key] of FILLS) (next[key] as number) = 0;
    // The cards keep their costs; the line follows them again.
    next.excursionsTotal = rowsTotal();
    setExcursionsTyped(false);
    next.pointsCredit = 0;
    // Your own lines keep their names; only the figures go.
    next.customLines = (a.customLines ?? []).map((c) => ({ ...c, amount: 0 }));
    setPrev(null);
    setA(next);
    setBasis({});
    toast({ message: "Prices cleared", undo: () => { setA(a); setBasis(basis); setExcursionsTyped(excursionsTyped); } });
  };

  const undo = () => {
    if (!prev) return;
    setA(prev.a);
    setBasis(prev.basis);
    setPrev(null);
  };

  // Lines you name yourself under Additional (13 Oct 2026: replaced Gifts and
  // Tourist tax). A name and one figure each; ✕ takes it away, with Undo.
  const [focusCustom, setFocusCustom] = useState<string | null>(null);
  const addCustom = () => {
    const id = Date.now().toString(36);
    setA((p) => ({ ...p, customLines: [...(p.customLines ?? []), { id, label: "", amount: 0 }] }));
    setFocusCustom(id);
  };
  const setCustom = (id: string, patch: { label?: string; amount?: number }) => {
    setA((p) => ({ ...p, customLines: (p.customLines ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  };
  const removeCustom = (id: string) => {
    const lines = a.customLines ?? [];
    const at = lines.findIndex((c) => c.id === id);
    if (at < 0) return;
    const gone = lines[at];
    setA((p) => ({ ...p, customLines: (p.customLines ?? []).filter((c) => c.id !== id) }));
    toast({
      message: `Removed ${gone.label.trim() || "that cost"}`,
      undo: () => setA((p) => {
        const now = [...(p.customLines ?? [])];
        now.splice(Math.min(at, now.length), 0, gone);
        return { ...p, customLines: now };
      }),
    });
  };

  const persist = async (): Promise<boolean> => {
    setStatus("saving");
    const supabase = createClient();
    // The stored session: this runs on every edit and must not need the network
    // just to learn who is signed in.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) { setStatus("error"); return false; }
    {
      const { error } = await supabase.from("trip_budgets").upsert(
        {
          trip_id: tripId,
          user_id: user.id,
          // fxBase (7 Oct 2026): the currency the rate is in, so a typed rate
          // reads right for a viewer whose home is elsewhere (lib/budget/load).
          assumptions: { ...a, excursionsTotal: excursionsTyped ? a.excursionsTotal : 0, fxTyped, fxBase: homeCurrency } as unknown as Record<string, unknown>,
          // NOT NULL: always the number in use; fxTyped above says whether it
          // is yours or the day's market rate.
          fx_to_cad: fx,
          // Kept so the working survives the session — the question comes in
          // March, not thirty seconds after the button.
          basis,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "trip_id" },
      );
      // "Saved" used to light before the server answered (UX audit, Sep
      // 2026, finding 1). It lights on success only; a refusal says so.
      if (error) {
        setStatus("error");
        return false;
      }
      setStatus("saved");
      wrote.current = true;
      return true;
    }
  };

  const wrote = useRef(false);
  const pending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    pending.current = true;
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = false;
      void persistRef.current();
    }, 700);
  }, [a, basis, fx, fxTyped, excursionsTyped]);
  // Closed from outside (Escape, a swipe, the backdrop): send what is waiting.
  useEffect(() => () => {
    if (!pending.current) return;
    if (timer.current) clearTimeout(timer.current);
    pending.current = false;
    void persistRef.current();
  }, []);
  const close = async () => {
    if (pending.current) {
      if (timer.current) clearTimeout(timer.current);
      pending.current = false;
      await persistRef.current();
    }
    if (wrote.current) router.refresh();
    if (onDismiss) onDismiss();
    else router.back();
  };

  // Dog boarding shows only for someone who boards one (Brennan, 22 Dec 2026).
  const dogShown = useRef(dogOwner || initialAssumptions.dogEnabled).current;
  const standard = est.lines.filter((l) => l.group === "standard");
  const additional = est.lines.filter((l) => l.group === "additional" && (l.key !== "dog" || dogShown));
  const sum = (ls: EstimateLine[]) => ls.reduce((s, l) => s + (l.enabled ? l.amount : 0), 0);
  /** How many costs a folded section holds; Food counts once. */
  const count = (ls: EstimateLine[]) => {
    const n = new Set(ls.filter((l) => l.enabled && l.amount > 0).map((l) => l.parent ?? l.key)).size;
    return n ? `${n} ${n === 1 ? "item" : "items"}` : undefined;
  };
  const flip = (k: keyof typeof open) => () => setOpen((p) => ({ ...p, [k]: !p[k] }));
  const food = standard.filter((l) => l.parent === "food");
  const priceLine = (l: EstimateLine) => (
    <PriceLine key={l.key} line={l} sym={hs} notNeeded={(a.notNeeded ?? []).includes(l.unitKey as PriceKey)}
      onPrice={(v, typed) => setPrice(l.unitKey as PriceKey, v, typed)}
      onCount={(v) => setNum(l.countKey, String(v))} />
  );
  const shownItems = open.all ? order : order.slice(0, FIRST);
  const byId = new Map(items.map((x) => [x.cardId, x]));
  const whyLines = est.lines.filter((l) => basis[l.key] && l.key !== "excursions" && (l.key !== "dog" || dogShown));
  const showRate = cardCurrency !== homeCurrency && Object.keys(basis).length > 0;
  const pcts = Array.from(new Set([0, 5, 10, a.contingencyPct])).sort((x, y) => x - y);

  return (
    // Overlay.tsx's contract: a flex column with a `flex-1 min-h-0 overflow-y-auto`
    // body, and the root a flex ITEM (`flex-1 min-h-0`), never `h-full`: the
    // desktop card is height-auto and a percentage height left it unscrollable.
    <div className={variant === "overlay" ? "flex-1 min-h-0 flex flex-col bg-white" : "min-h-screen bg-white pb-24"}
      style={variant === "overlay" ? undefined : { paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
      <div className="flex items-center justify-between px-5 pt-3 flex-shrink-0 mx-auto w-full max-w-[560px]">
        <h3 className="min-w-0 truncate text-[17px] font-semibold" style={{ color: INK }}>
          Budget <span className="ml-1 font-normal" style={{ color: CAPTION }}>{tripTitle}</span>
        </h3>
        <button type="button" onClick={() => void close()} aria-label="Close"
          className="relative ml-3 shrink-0 w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
          <span aria-hidden="true" data-testid="budget-close-target" className="absolute -inset-2" />
          <X size={13} weight="bold" color="#6B7280" />
        </button>
      </div>

      <div className={`mx-auto w-full max-w-[560px] px-3 ${variant === "overlay" ? "flex-1 min-h-0 overflow-y-auto pb-24" : ""}`}>
        <div className="px-2 pt-1 pb-4 text-[38px] font-medium leading-[1.1]" style={{ color: INK }} data-testid="budget-total">{cad(est.total)}</div>

        <div className={`${BOXED_ROWS} overflow-hidden`}>
          <Fold label="Standard" walk="budget-standard" note={open.standard ? undefined : count(standard)}
            amount={cad(sum(standard))} open={open.standard} onToggle={flip("standard")} />
          {open.standard && standard.map((l) => {
            if (l.parent) {
              if (l !== food[0]) return null;
              const blank = food.every((f) => f.unit === 0);
              return (
                <Fragment key="food">
                  <Fold inner label="Food" amount={blank ? "—" : cad(sum(food))} open={open.food} onToggle={flip("food")} />
                  {open.food && food.map(priceLine)}
                </Fragment>
              );
            }
            if (l.key !== "excursions") return priceLine(l);
            // No activities on the days: one figure to type.
            if (!items.length) return (
              <Line key={l.key} name="Excursions" amount={<>{hs}<Num value={a.excursionsTotal} label="Excursions unit cost" onValue={(v) => setNum("excursionsTotal", String(v))} /></>} />
            );
            return (
              <Fragment key={l.key}>
                <Fold inner label="Excursions" note={open.excursions ? undefined : String(items.length)}
                  amount={cad(l.amount)} open={open.excursions} onToggle={() => { sortItems(items); flip("excursions")(); }} />
                {open.excursions && shownItems.map((id) => {
                  const x = byId.get(id);
                  if (!x) return null;
                  const from = x.fromTicket ? "ticket" : x.found?.kind;
                  return (
                    <Line key={id} light wrap name={x.title}
                      amount={x.amount == null ? "—" : x.amount === 0 ? "Free" : cad(rowTotal(x, fx))}
                      math={x.confirmed && x.amount != null ? <Booked /> : (
                        <>
                          {sym(x.currency)}<Num value={x.amount} zero blank="–" label={`${x.title} cost each`}
                            onValue={(v, typed) => setItem(id, { amount: typed ? v : x.amount == null ? null : v })}
                            onDone={(raw) => void saveItemAmount(id, raw)} />
                          {x.per === "person" && <> × <Num value={x.people} zero label={`${x.title} people`}
                            onValue={(v) => setItem(id, { people: Math.floor(v) })}
                            onDone={(raw) => void saveItemPeople(id, raw)} /></>}
                          {/* Where the price came from: a link when it was found online. */}
                          {x.amount != null && from && <> · {from === "found" && x.found?.url
                            ? <a href={x.found.url} target="_blank" rel="noopener" className="underline underline-offset-2">found</a>
                            : from}</>}
                        </>
                      )} />
                  );
                })}
                {open.excursions && items.length > FIRST && (
                  <button type="button" onClick={flip("all")} className="w-full min-h-[46px] pl-10 text-left text-[15px]" style={{ color: CAPTION }}>
                    {open.all ? "Show fewer" : `Show all ${items.length}`}
                  </button>
                )}
              </Fragment>
            );
          })}

          <Fold label="Additional" walk="budget-additional" note={open.additional ? undefined : count(additional)}
            amount={cad(sum(additional))} open={open.additional} onToggle={flip("additional")} />
          {open.additional && additional.map((l) => l.customId ? (
            <Line key={l.key}
              name={<input type="text" value={l.label} autoFocus={focusCustom === l.customId} placeholder="Name" aria-label="Cost name"
                onChange={(e) => setCustom(l.customId!, { label: e.target.value })}
                className="w-full py-3 -my-3 bg-transparent outline-none placeholder:text-[rgba(26,26,46,0.5)]" style={{ color: INK, caretColor: SIENNA }} />}
              amount={
                <span className="inline-flex items-center">
                  {hs}<Num value={l.unit} label={`${l.label || "Cost"} amount`} onValue={(v) => setCustom(l.customId!, { amount: v })} />
                  <button type="button" onClick={() => removeCustom(l.customId!)} aria-label={`Remove ${l.label || "this cost"}`}
                    className="relative ml-3 -mr-1 w-6 h-6 flex items-center justify-center" style={{ color: SOFT }}>
                    <span aria-hidden="true" className="absolute -inset-2" /><X size={13} weight="bold" />
                  </button>
                </span>
              } />
          ) : priceLine(l))}
          {open.additional && (
            <button type="button" onClick={addCustom} data-walk="budget-add-cost"
              className="w-full min-h-[56px] pl-10 text-left text-[15px] font-medium" style={{ color: SIENNA }}>+ Add a cost</button>
          )}

          <Fold label="Contingency" note={a.contingencyPct ? `${a.contingencyPct}%` : undefined}
            amount={cad(est.contingency)} open={open.contingency} onToggle={flip("contingency")} />
          {open.contingency && pcts.map((p) => (
            <button key={p} type="button" aria-pressed={p === a.contingencyPct}
              onClick={() => { setNum("contingencyPct", String(p)); setOpen((o) => ({ ...o, contingency: false })); }}
              className="w-full min-h-[46px] flex items-center justify-between pl-10 pr-[17px] text-left text-[15px]" style={{ color: INK }}>
              {p ? `${p}%` : "None"}
              {p === a.contingencyPct && <Check size={14} weight="bold" color={GREEN} aria-hidden />}
            </button>
          ))}

          {/* Another household along: the count is the switch, and both halves add up to the total. */}
          <Fold label="Sharing" note={est.split ? `${est.split.guestPeople} of ${a.people} are theirs` : undefined}
            amount={est.split ? cad(est.split.guests) : <span className="text-[14px] font-normal" style={{ color: CAPTION }}>Just you</span>}
            open={open.sharing} onToggle={flip("sharing")} />
          {open.sharing && (
            <>
              <Line name="Other travellers" amount={<>
                <Num value={a.guestPeople} label="Travellers in the other household"
                  onValue={(v) => setNum("guestPeople", String(Math.min(a.people, Math.round(v))))} />
                <span className="text-[14px] font-normal" style={{ color: CAPTION }}> of {a.people}</span></>} />
              {est.split && (
                <>
                  <Line name="Their share" amount={<>
                    <Num value={a.guestSharePct} zero label="Their share of the shared costs, percent"
                      onValue={(v) => setNum("guestSharePct", String(Math.min(100, v)))} />
                    <span className="text-[14px] font-normal" style={{ color: CAPTION }}> %</span></>} />
                  <Line light name={`You ${cad(est.split.us)}`} amount={`Them ${cad(est.split.guests)}`} />
                </>
              )}
            </>
          )}
        </div>

        {(whyLines.length > 0 || showRate) && (
          <div className={`${BOXED_ROWS} overflow-hidden mt-3`}>
            <button type="button" onClick={() => setWhy((w) => !w)} aria-expanded={why}
              className="w-full min-h-[46px] flex items-center justify-between px-[15px] text-[15px] font-semibold" style={{ color: INK }}>
              Budget assumptions <Caret open={why} />
            </button>
            {why && whyLines.map((l) => (
              <div key={l.key} className="px-[15px] py-[11px] text-[15px]" style={{ color: INK }}>
                <div className="flex justify-between gap-3 font-medium"><span>{l.label}</span><span>{cad(l.unit)}</span></div>
                <div className="text-[13.5px]" style={{ color: CAPTION }}>{basis[l.key]}</div>
              </div>
            ))}
            {why && showRate && (
              <div className="px-[15px] py-[11px] text-[15px] focus-within:bg-[#F7F7F9]" style={{ color: INK }}>
                <div className="flex justify-between gap-3 font-medium">
                  <span>Exchange rate</span>
                  <Num value={fx} label="Exchange rate to the dollar" onValue={(v, typed) => { if (v > 0) setRate(v, typed || fxTyped); }} />
                </div>
                <div className="text-[13.5px]" style={{ color: CAPTION }}>
                  {fxTyped
                    ? `${perUnit}. Yours; `
                    : fxSource === "live"
                      ? `${perUnit}, today's rate. `
                      : fxSource === "reference"
                        ? `${perUnit}, the ${fxReferenceMonth ?? "reference"} rate (today's couldn't be fetched). `
                        : `${perUnit}, the last rate saved here. `}
                  {fxTyped ? (
                    <button type="button" className="underline underline-offset-2" onClick={() => setRate(fxToCad, false)}>use today&rsquo;s rate</button>
                  ) : "Type one to lock it."}
                </div>
              </div>
            )}
          </div>
        )}

        {(emptyKeys.length > 0 || blankRows > 0) && (
          <button type="button" onClick={runSuggest} disabled={finding}
            className="w-full h-12 rounded-full mt-4 text-[15px] font-medium"
            style={{ border: "1px solid rgba(26,26,46,0.22)", color: INK, opacity: finding ? 0.7 : 1 }}>
            {finding ? `Finding ${blankRows} ${blankRows === 1 ? "price" : "prices"}…` : "Budget from this journey"}
          </button>
        )}

        {(filledKeys.length > 0 || a.pointsCredit !== 0) && (
          <button type="button" onClick={runClear} className="block mx-auto mt-1 min-h-[44px] px-4 text-[14px]" style={{ color: CAPTION }}>Clear all prices</button>
        )}

        {prev && (
          <button type="button" onClick={undo} className="block mx-auto min-h-[44px] px-4 text-[14px]" style={{ color: SIENNA }}>Undo</button>
        )}

        {/* Every change saves itself; only a failure speaks. */}
        {status === "error" && (
          <p className="text-center text-[13.5px] mt-3 flex items-center justify-center gap-1.5" aria-live="polite">
            <span style={{ color: SIENNA }}>Couldn&apos;t save.</span>
            <button type="button" className="underline underline-offset-2" style={{ color: CAPTION }} onClick={() => void persistRef.current()}>Try again</button>
          </p>
        )}
      </div>
    </div>
  );
}

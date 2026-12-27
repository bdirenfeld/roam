"use client";

// ── Guides ────────────────────────────────────────────────────────────────
// Opened from the Guides row in Bookings (6 Dec 2026, clickable mock approved:
// "There needed to be one row that said Guides and you needed to upload it").
// What a cruise line or host hands you that is not a booking: upload a PDF or
// photo, or paste a host's message; Roam reads it once (/api/guides) and keeps
// it on the trip. One sheet for every kind (lib/guides/guide):
//   a cruise booklet opens on its ports, then a port's tours in the booklet's
//   own groups; a house guide or a message opens straight on its groups.
// + runs the connector's own add (/api/guides/add): a restaurant goes on the
// map, a tour on its port's day, a host's service on the day you pick.
// Guests the trip is shared with read it; only the owner adds.

import { useCallback, useEffect, useRef, useState } from "react";
import { SHEET_WRAP_DESK, SHEET_PANEL_DESK, SHEET_HANDLE_DESK } from "@/components/ui/centredSheet";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { guideCountLabel, shortDate, type GuideContent } from "@/lib/guides/guide";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
const FAINT = "rgba(26,26,46,0.40)";
const RULE = "rgba(26,26,46,0.10)";
const GREEN = "#1F7A55";
const SHOW = 4;

export type GuideRow = { id: string; trip_id: string; title: string; source: string; source_name: string | null; content: GuideContent; created_at: string };

interface Props {
  tripId: string;
  owner: boolean;
  guides: GuideRow[];
  onGuides: (g: GuideRow[]) => void;
  onClose: () => void;
}

type View = { at: "list" } | { at: "paste" } | { at: "guide"; id: string; place: number | null };

const Chevron = () => <span aria-hidden="true" className="text-[17px] flex-shrink-0" style={{ color: FAINT }}>›</span>;
const Section = ({ children }: { children: React.ReactNode }) => (
  <h4 className="text-[11.5px] font-bold tracking-[0.04em] uppercase mt-4 mb-1" style={{ color: CAPTION }}>{children}</h4>
);

export default function GuidesSheet({ tripId, owner, guides, onGuides, onClose }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>({ at: "list" });
  const [reading, setReading] = useState(false);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [pickDay, setPickDay] = useState<{ place: number; group: number; item: number; name: string } | null>(null);
  const [days, setDays] = useState<string[]>([]);

  useEffect(() => {
    supabase.from("days").select("date").eq("trip_id", tripId).order("date").then(({ data }) => setDays(((data ?? []) as { date: string }[]).map((d) => d.date)));
  }, [supabase, tripId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const saved = useCallback((g: GuideRow) => {
    onGuides([...guides, g]);
    setView({ at: "guide", id: g.id, place: null });
    toast({ message: `Guide saved. ${guideCountLabel(g.content)} found.` });
  }, [guides, onGuides, toast]);

  const send = useCallback(async (body: FormData | string) => {
    setReading(true);
    try {
      const res = await fetch("/api/guides", typeof body === "string"
        ? { method: "POST", headers: { "content-type": "application/json" }, body }
        : { method: "POST", body });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.guide) { toast({ message: out.error ?? "Couldn't read that guide. Try again." }); return false; }
      saved(out.guide as GuideRow);
      return true;
    } catch {
      toast({ message: "No connection. Try again when you're back online." });
      return false;
    } finally { setReading(false); }
  }, [saved, toast]);

  const onFile = (f: File | undefined) => {
    if (!f) return;
    const fd = new FormData();
    fd.append("trip_id", tripId);
    fd.append("file", f);
    void send(fd);
  };

  const guide = view.at === "guide" ? guides.find((g) => g.id === view.id) ?? null : null;
  const multi = !!guide && guide.content.places.length > 1;
  const placeIdx = guide ? (multi ? (view.at === "guide" ? view.place : null) : 0) : null;
  const place = guide && placeIdx !== null ? guide.content.places[placeIdx] : null;

  const add = async (pi: number, gi: number, ii: number, day?: string) => {
    if (!guide || busy) return;
    const key = `${pi}:${gi}:${ii}`;
    setBusy(key);
    try {
      const res = await fetch("/api/guides/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guide_id: guide.id, place: pi, group: gi, item: ii, day: day ?? null }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.card_id) { toast({ message: out.error ?? "Couldn't add that one. Try again." }); return; }
      if (out.content) onGuides(guides.map((g) => (g.id === guide.id ? { ...g, content: out.content } : g)));
      toast({ message: `Added ${out.where ?? ""}.`.replace(" .", ".") });
      router.refresh();
    } catch {
      toast({ message: "No connection. Try again when you're back online." });
    } finally { setBusy(null); }
  };

  const remove = async (g: GuideRow) => {
    const { error } = await supabase.from("trip_guides").delete().eq("id", g.id);
    if (error) { toast({ message: "Couldn't remove that guide. Try again." }); return; }
    onGuides(guides.filter((x) => x.id !== g.id));
    setView({ at: "list" });
    toast({
      message: "Guide removed",
      undo: async () => {
        const { error: e } = await supabase.from("trip_guides").insert(g);
        if (!e) onGuides([...guides.filter((x) => x.id !== g.id), g]);
      },
    });
  };

  const back = () => {
    if (view.at === "guide" && multi && view.place !== null) setView({ at: "guide", id: view.id, place: null });
    else setView({ at: "list" });
  };

  return (
    <div className={`fixed inset-0 z-[75] flex items-end ${SHEET_WRAP_DESK}`} onClick={(e) => e.target === e.currentTarget && onClose()} data-testid="guides-sheet">
      <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
      {/* On a computer: Bookings' window, no shorter than Bookings so the two feel like one (27 Dec 2026). */}
      <div data-testid="guides-panel" className={`relative w-full max-w-mobile mx-auto bg-white rounded-t-2xl shadow-sheet h-[90dvh] md:h-auto md:min-h-[366px] flex flex-col animate-in slide-in-from-bottom duration-300 ${SHEET_PANEL_DESK}`}>
        <div className={`flex justify-center pt-2.5 flex-shrink-0 ${SHEET_HANDLE_DESK}`}><div className="w-9 h-[3px] rounded-full bg-gray-200" /></div>
        <div className="flex items-start justify-between gap-3 px-5 pt-2 md:pt-3 pb-1 flex-shrink-0">
          <div className="min-w-0">
            <button type="button" onClick={view.at === "list" ? onClose : back} className="text-[13px] py-1" style={{ color: CAPTION }}>
              ‹ {view.at === "list" ? "Bookings" : view.at === "guide" && multi && view.place !== null ? guide?.title : "Guides"}
            </button>
            <h3 className="text-[17px] font-semibold leading-snug" style={{ color: INK }}>
              {view.at === "list" ? "Guides" : view.at === "paste" ? "Paste a message from your host" : place && multi ? `${place.name.split(",")[0]} · ${place.date ? shortDate(place.date) : ""}` : guide?.title}
            </h3>
            {guide && (
              <p className="text-[12.5px]" style={{ color: CAPTION }}>
                {place && multi
                  ? [place.hours ? `Ship in port ${place.hours}` : null, `${place.groups.reduce((n, g) => n + g.items.length, 0)} tours`].filter(Boolean).join(" · ")
                  : [guide.source === "text" ? "Pasted message" : guide.source_name, guideCountLabel(guide.content)].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <button onClick={onClose} className="relative mt-1 w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0" aria-label="Close">
            <span aria-hidden="true" className="absolute -inset-2" />
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-8">
          {view.at === "list" && (
            <>
              <p className="text-[13.5px] leading-snug mt-1 mb-3" style={{ color: CAPTION }}>
                Tips from your cruise line or host: places to eat, things to do, services they offer.
              </p>
              {owner && (reading ? (
                <p className="py-3 text-center text-[14px]" style={{ color: INK }} data-testid="guides-reading">Reading it… a long booklet takes a minute.</p>
              ) : (
                <>
                  <button type="button" onClick={() => fileRef.current?.click()} className="w-full h-12 rounded-xl text-[15px] font-semibold flex items-center justify-center gap-2" style={{ boxShadow: "inset 0 0 0 1.5px #C8C8CE", color: INK }} data-testid="guides-upload">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M5 20h14" /></svg>
                    Upload a guide
                  </button>
                  <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
                  <p className="text-center text-[13px] mt-2.5 mb-2" style={{ color: CAPTION }}>
                    or{" "}
                    <button type="button" onClick={() => setView({ at: "paste" })} className="underline underline-offset-[3px] py-1.5" style={{ color: INK }}>paste a message from your host</button>
                  </p>
                </>
              ))}
              {guides.length === 0 ? (
                <p className="py-4 text-center text-[13.5px]" style={{ borderTop: `1px solid ${RULE}`, color: CAPTION }}>No guides yet.</p>
              ) : guides.map((g) => (
                <button key={g.id} type="button" onClick={() => setView({ at: "guide", id: g.id, place: null })} className="w-full flex items-center gap-2 py-3 text-left active:opacity-70" style={{ borderTop: `1px solid ${RULE}` }} data-testid="guides-item">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold truncate" style={{ color: INK }}>{g.title}</span>
                    <span className="block text-[12.5px]" style={{ color: CAPTION }}>{[g.source === "text" ? "Pasted message" : g.source_name, guideCountLabel(g.content)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Chevron />
                </button>
              ))}
            </>
          )}

          {view.at === "paste" && (
            <form onSubmit={async (e) => { e.preventDefault(); if (text.trim() && await send(JSON.stringify({ trip_id: tripId, text }))) setText(""); }}>
              <label htmlFor="guide-paste" className="block text-[13px] font-semibold mt-3 mb-1.5" style={{ color: INK }}>An email, a WhatsApp, a welcome note</label>
              <textarea id="guide-paste" value={text} onChange={(e) => setText(e.target.value)} rows={9} className="w-full rounded-xl p-3 text-[15px] leading-snug resize-none" style={{ boxShadow: "inset 0 0 0 1.5px #C8C8CE", color: INK }} placeholder="Paste it here" />
              <button type="submit" disabled={!text.trim() || reading} className="w-full mt-3 py-3 rounded-xl text-[15px] font-semibold disabled:opacity-50" style={{ background: INK, color: "#F5F4F1" }}>
                {reading ? "Reading it…" : "Save as a guide"}
              </button>
            </form>
          )}

          {guide && view.at === "guide" && (
            <>
              {!(multi && place) && guide.content.good.length > 0 && (
                <>
                  <Section>Good to know</Section>
                  {guide.content.good.map((n, i) => (
                    <div key={i} className="flex gap-2.5 py-1.5">
                      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0" style={{ background: INK }} />
                      <span><span className="block text-[14.5px] font-semibold" style={{ color: INK }}>{n.t}</span>{n.s && <span className="block text-[13px]" style={{ color: CAPTION }}>{n.s}</span>}</span>
                    </div>
                  ))}
                </>
              )}

              {multi && !place && (
                <>
                  <Section>Tours by port</Section>
                  {guide.content.places.map((p, i) => {
                    const n = p.groups.reduce((m, g) => m + g.items.length, 0);
                    const on = p.groups.reduce((m, g) => m + g.items.filter((it) => it.card_id).length, 0);
                    return (
                      <button key={i} type="button" onClick={() => setView({ at: "guide", id: guide.id, place: i })} className="w-full flex items-center gap-2 py-3 text-left active:opacity-70" style={{ borderTop: `1px solid ${RULE}` }} data-testid="guides-port">
                        <span className="flex-1 min-w-0">
                          <span className="block text-[15px] font-semibold" style={{ color: INK }}>{p.name}{p.date ? ` · ${shortDate(p.date)}` : ""}</span>
                          <span className="block text-[12.5px]" style={{ color: CAPTION }}>{n} {n === 1 ? "tour" : "tours"}{on ? ` · ${on} on your days` : ""}</span>
                        </span>
                        <Chevron />
                      </button>
                    );
                  })}
                </>
              )}

              {place && placeIdx !== null && place.groups.map((g, gi) => {
                const k = `${guide.id}:${placeIdx}:${gi}`;
                const all = open[k];
                const shown = all ? g.items : g.items.slice(0, SHOW);
                return (
                  <div key={gi}>
                    <Section>{g.label} ({g.items.length})</Section>
                    {shown.map((it, ii) => {
                      const key = `${placeIdx}:${gi}:${ii}`;
                      return (
                        <div key={ii} className="flex items-center gap-3 py-2" data-testid="guides-tip">
                          <span className="flex-1 min-w-0">
                            <span className="block text-[14.5px] font-semibold" style={{ color: INK }}>{it.name}</span>
                            <span className="block text-[13px]" style={{ color: CAPTION }}>
                              {it.sub}{it.card_id && <span className="font-semibold" style={{ color: GREEN }}>{it.sub ? " · " : ""}{it.where ?? "added"}</span>}
                            </span>
                          </span>
                          {owner && (it.card_id ? (
                            <span aria-label="Added" className="w-[34px] h-[34px] rounded-full grid place-items-center text-[14px] font-bold flex-shrink-0" style={{ background: GREEN, color: "#fff" }}>✓</span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Add ${it.name}`}
                              disabled={!!busy}
                              onClick={() => (g.kind === "service" ? setPickDay({ place: placeIdx, group: gi, item: ii, name: it.name }) : add(placeIdx, gi, ii))}
                              className="relative w-[34px] h-[34px] rounded-full grid place-items-center text-[20px] leading-none flex-shrink-0 disabled:opacity-50"
                              style={{ boxShadow: "inset 0 0 0 1.5px #C8C8CE", color: INK }}
                            >
                              <span aria-hidden="true" className="absolute -inset-[5px]" />
                              {busy === key ? "…" : "+"}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                    {g.items.length > SHOW && (
                      <button type="button" onClick={() => setOpen({ ...open, [k]: !all })} className="text-[13.5px] underline underline-offset-[3px] py-1.5" style={{ color: CAPTION }}>
                        {all ? "Show fewer" : `${g.items.length - SHOW} more`}
                      </button>
                    )}
                  </div>
                );
              })}

              {owner && !(multi && place) && (
                <div className="text-center pt-6">
                  <button type="button" onClick={() => remove(guide)} className="text-[13px] underline underline-offset-[3px] py-1.5" style={{ color: CAPTION }}>Remove this guide</button>
                </div>
              )}
            </>
          )}
        </div>

        {pickDay && (
          <div className="absolute inset-0 z-10 flex items-end rounded-t-2xl overflow-hidden" onClick={(e) => e.target === e.currentTarget && setPickDay(null)}>
            <div className="absolute inset-0 bg-black/30" />
            <div className="relative w-full bg-white rounded-t-2xl px-5 pt-4 pb-6 max-h-[75%] overflow-y-auto">
              <h4 className="text-[16px] font-semibold" style={{ color: INK }}>Which day?</h4>
              <p className="text-[13px] mb-2" style={{ color: CAPTION }}>{pickDay.name}</p>
              {days.map((d) => (
                <button key={d} type="button" onClick={() => { const p = pickDay; setPickDay(null); void add(p.place, p.group, p.item, d); }} className="w-full text-left py-3 text-[15px]" style={{ borderTop: `1px solid ${RULE}`, color: INK }}>
                  {shortDate(d)}
                </button>
              ))}
              <button type="button" onClick={() => { const p = pickDay; setPickDay(null); void add(p.place, p.group, p.item); }} className="w-full text-left py-3 text-[15px]" style={{ borderTop: `1px solid ${RULE}`, color: CAPTION }}>
                Not sure yet: save it for later
              </button>
              <button type="button" onClick={() => setPickDay(null)} className="w-full mt-2 py-3 rounded-xl text-[14px] font-semibold" style={{ boxShadow: "inset 0 0 0 1.5px #C8C8CE", color: INK }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

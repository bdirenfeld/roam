/**
 * Autopilot (25 Dec 2026): one switch on the dashboard. On, Roam sends each person the message for the step they are
 * stuck at, once, the way most likely to reach them (`bestWay`), with no yes from Brennan. Off, nothing goes without his yes.
 */
import { randomUUID } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { loadAdmin } from "./load";
import { STOPS, buildModel, nextStep, type Model } from "./model";
import { EMAILS_A_RUN, autoReady, bestWay, duds, type LastRun } from "./kinds";
import { brakeReason } from "./brake";
import { checkBounces } from "./bounces";
import { subjectOf } from "./email";
import { sendEmail, sendNotes, type Wanted } from "./send";
import { MOST, type By } from "./shown";

export * from "./kinds";

type Admin = ReturnType<typeof createAdminClient>;
const KEY = "autopilot", STOPPED = "autopilot_stopped", LAST = "autopilot_last";
export type Auto = Wanted & { by: By };

const lastSeen = (p: { last: string | null; joined: string } | undefined): string => p?.last ?? p?.joined ?? "";
/** What autopilot would send right now, step by step. 200 a step at most each run; the rest go the next day. */
export function autoList(m: Model, newId: () => string = randomUUID): Record<string, Auto[]> {
  const out: Record<string, Auto[]> = {};
  const off = duds(m);
  for (const step of STOPS) {
    // Its message brings almost nobody back: not sent until the words change.
    if (off.includes(step)) continue;
    // Whoever was in Roam most lately first: they are the likeliest to come back.
    const rows = m.people.filter((p) => p.why === step && autoReady(p, m.today)).sort((a, b) => lastSeen(b).localeCompare(lastSeen(a))).slice(0, MOST);
    if (rows.length) out[step] = rows.map((p) => { const s = nextStep(p, m.today)!; return { id: newId(), userId: p.id, tripId: p.main?.id ?? null, step, subject: subjectOf(p, step), body: s.message, wording: s.wording, by: bestWay(p, m.today)! }; });
  }
  return out;
}

/** Off when it can't be read (before migration 045, or the database is down): unsure never sends. */
export async function autopilotOn(db: Admin): Promise<boolean> {
  const { data, error } = await db.from("admin_settings").select("value").eq("key", KEY).maybeSingle();
  return !error && data?.value === true;
}
/** Why it stopped itself and when, until it is switched on again. */
export interface Stopped { reason: string; at: string }
export async function autopilotStopped(db: Admin): Promise<Stopped | null> {
  const { data, error } = await db.from("admin_settings").select("value").eq("key", STOPPED).maybeSingle();
  const v = error ? null : (data?.value as Partial<Stopped> | null);
  return v && typeof v.reason === "string" && typeof v.at === "string" ? { reason: v.reason, at: v.at } : null;
}
/** What the last run did, for the line under the switch. */
export async function autopilotLast(db: Admin): Promise<LastRun | null> {
  const { data, error } = await db.from("admin_settings").select("value").eq("key", LAST).maybeSingle();
  const v = error ? null : (data?.value as Partial<LastRun> | null);
  return v && typeof v.at === "string" && typeof v.sent === "number" ? { at: v.at, sent: v.sent, failed: typeof v.failed === "number" ? v.failed : 0 } : null;
}
export async function setAutopilot(db: Admin, on: boolean, why: string | null = null): Promise<boolean> {
  const now = new Date().toISOString();
  // Switched on by hand: the old reason goes. Stopped by itself: the reason is kept.
  const { error } = await db.from("admin_settings").upsert([{ key: KEY, value: on, updated_at: now }, ...(on || why ? [{ key: STOPPED, value: why ? { reason: why, at: now } : false, updated_at: now }] : [])]);
  if (error) console.error("[Roam] autopilot:", error.message);
  return !error;
}

export interface AutoRun { on: boolean; sent: Record<string, number>; failed: string[]; /** It switched itself off, and why. */ stopped?: string }
/** One run: nothing when it is off. The same rules as his own yes (lib/admin/send): never the blocked, never the same message twice. */
export async function runAutopilot(db: Admin): Promise<AutoRun> {
  const run: AutoRun = { on: await autopilotOn(db), sent: {}, failed: [] };
  if (!run.on) return run;
  // First what became of yesterday's emails, so a bounce counts before anything else goes.
  await checkBounces(db, process.env.RESEND_API_KEY);
  const all = await loadAdmin(db);
  if (!all) throw new Error("couldn't load the people");
  const m = buildModel(all.snapshot, all.today, ADMIN_USER_IDS), why = brakeReason(m);
  if (why) {
    if (!(await setAutopilot(db, false, why))) throw new Error("couldn't switch off");
    return { ...run, on: false, stopped: why };
  }
  const lists = autoList(m);
  // The day's emails go to whoever was in Roam most lately, whatever step they are at; the rest go tomorrow.
  const mailNow = new Set(Object.values(lists).flat().filter((x) => x.by === "email").sort((a, b) => lastSeen(m.byId.get(b.userId as string)).localeCompare(lastSeen(m.byId.get(a.userId as string)))).slice(0, EMAILS_A_RUN).map((x) => x.id));
  for (const [step, list] of Object.entries(lists)) {
    let n = 0, bad = false;
    for (const by of ["app", "ai"] as const) {
      const rows = list.filter((x) => x.by === by);
      if (!rows.length) continue;
      let out = await sendNotes(db, rows, by);
      // Their AI is no longer connected: inside Roam instead, not nothing.
      if (by === "ai" && !("sent" in out)) out = await sendNotes(db, rows, "app");
      if ("sent" in out) n += out.sent.length;
      // 409: somebody else sent them first. Anything else didn't go, and tomorrow tries again.
      else if (out.status !== 409) bad = true;
    }
    for (const x of list.filter((r) => r.by === "email" && mailNow.has(r.id))) {
      const out = await sendEmail(db, "", x);
      if ("sent" in out) n++;
      else if (out.status !== 409) bad = true;
    }
    if (n) run.sent[step] = n;
    if (bad) run.failed.push(step);
  }
  const now = new Date().toISOString(), last: LastRun = { at: now, sent: Object.values(run.sent).reduce((a, b) => a + b, 0), failed: run.failed.length };
  const { error } = await db.from("admin_settings").upsert([{ key: LAST, value: last, updated_at: now }]);
  if (error) console.error("[Roam] autopilot last run:", error.message);
  return run;
}

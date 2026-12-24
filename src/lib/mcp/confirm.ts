/**
 * Preview first, then yes (24 Dec 2026). A preview hands out a code signed over exactly what it showed; the second
 * call works only with that code and only while the same thing would still happen. Nothing is stored.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const CONFIRM_MINUTES = 60;

function sign(text: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createHmac("sha256", secret).update(`roam admin confirm\n${text}`).digest("hex");
}

/** `what` is everything the preview showed: who, how, and every word. */
export const confirmCode = (what: unknown, now = Date.now()): string => { const at = Math.floor(now / 1000).toString(36); return `${at}.${sign(`${at}\n${JSON.stringify(what)}`)}`; };

export function confirms(code: string, what: unknown, now = Date.now()): boolean {
  const [at, sig, more] = code.split(".");
  if (!at || !sig || more !== undefined) return false;
  const age = now - parseInt(at, 36) * 1000;
  if (!(age >= -60_000 && age <= CONFIRM_MINUTES * 60_000)) return false;
  const want = Buffer.from(sign(`${at}\n${JSON.stringify(what)}`)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The same yes always makes the same message id, so a yes that arrives twice can't send twice. */
export function idFor(code: string, who: string): string {
  const h = sign(`id\n${code}\n${who}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

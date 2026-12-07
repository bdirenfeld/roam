/**
 * Where a journey's cover may be fetched from, for the trip picture (7 Dec 2026).
 *
 * The picture is drawn on a canvas and has to leave as a file, so its cover
 * must come from Roam's own address: a photo loaded straight from another
 * site either taints the canvas or, on an iPhone that already has it cached
 * from the trips list, fails to load at all. /api/trips/[id]/cover fetches the
 * cover and hands the bytes back; this decides what it is allowed to fetch.
 *
 * A cover address is whatever was saved on the journey, so it is not trusted:
 * https only, a real host name, never this machine or a private network.
 */
export function coverSource(cover: string | null | undefined, origin: string): { url: string; own: boolean } | null {
  const raw = (cover ?? "").trim();
  if (!raw) return null;
  // One of Roam's own paths (/api/places/photo?…).
  if (raw.startsWith("/") && !raw.startsWith("//")) return { url: new URL(raw, origin).toString(), own: true };
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) return null;
  // An address written as numbers (IPv4 or IPv6) is never a photo host.
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return null;
  return { url: u.toString(), own: u.origin === origin };
}

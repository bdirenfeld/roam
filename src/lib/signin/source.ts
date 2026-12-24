/**
 * Where a new person came from (24 Dec 2026): one short name, kept from the first link they arrive on until they
 * have an account. Runs in the middleware, so nothing here may touch the server or the database.
 */
export const SOURCE_COOKIE = "roam_from";
export const SOURCE_DAYS = 30;
/** Joined through a trip someone shared with them. */
export const INVITE = "invite";
/** Nothing said where they came from. */
export const DIRECT = "direct";

/** Every channel a link may name, and the short spellings that mean the same one. */
const CHANNELS: Record<string, string> = {
  instagram: "Instagram", tiktok: "TikTok", email: "Email", reddit: "Reddit", betalist: "BetaList", facebook: "Facebook", linkedin: "LinkedIn", youtube: "YouTube",
  x: "X", threads: "Threads", pinterest: "Pinterest", whatsapp: "WhatsApp", google: "Google", bing: "Bing", friend: "Friend", chatgpt: "ChatGPT", claude: "Claude", other: "Other link",
};
const SHORT: Record<string, string> = { ig: "instagram", insta: "instagram", tt: "tiktok", mail: "email", outlook: "email", fb: "facebook", li: "linkedin", yt: "youtube", twitter: "x", wa: "whatsapp" };
/** What may follow the channel: where on it, then which wording (a letter or a number). */
const DETAILS: Record<string, string> = { dm: "DM", bio: "bio", post: "post", story: "story", reel: "reel", ad: "ad", video: "video", comment: "comment" };

/** Whose site they were on, when the link carries no tag. */
const HOSTS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)reddit\.com$/, "reddit"], [/(^|\.)betalist\.com$/, "betalist"], [/(^|\.)(facebook|messenger)\.com$/, "facebook"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"], [/(^|\.)threads\.(net|com)$/, "threads"],
  [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"], [/(^|\.)whatsapp\.com$/, "whatsapp"], [/^(mail\.google\.com|mail\.yahoo\.com|outlook\.(live|office|office365)\.com)$/, "email"],
  [/^(www\.)?google\.[a-z.]+$/, "google"], [/^(www\.)?bing\.com$/, "bing"], [/(^|\.)(chatgpt|openai)\.com$/, "chatgpt"], [/(^|\.)claude\.ai$/, "claude"],
];
/** Steps of signing in or paying, never where someone came from. */
const PASSING = /(^|\.)(accounts\.google\.[a-z.]+|supabase\.co|stripe\.com|vercel\.(app|com))$/;

/** "IG-DM-a" becomes "instagram-dm-a". Anything that isn't a channel's name is "other"; a trip's id, an address or a sentence is nothing at all. */
export function cleanSource(raw: string | null | undefined): string | null {
  const parts = (raw ?? "").trim().toLowerCase().split(/[-_]/);
  if (!/^[a-z]{1,20}$/.test(parts[0]) || parts.length > 4) return null;
  const channel = SHORT[parts[0]] ?? parts[0];
  if (!Object.hasOwn(CHANNELS, channel)) return parts.length > 3 ? null : "other";
  const rest = parts.slice(1).filter((p) => Object.hasOwn(DETAILS, p) || /^([a-z]|\d{1,2})$/.test(p)).slice(0, 2);
  return [channel, ...rest].join("-");
}

function fromReferrer(referrer: string | null | undefined, ownHost: string | null | undefined): string | null {
  let host: string;
  try { host = new URL(referrer ?? "").hostname.toLowerCase(); } catch { return null; }
  if (!host || host === (ownHost ?? "").split(":")[0].toLowerCase() || /(^|\.)planwithroam\.com$/.test(host) || PASSING.test(host)) return null;
  const known = HOSTS.find(([re]) => re.test(host));
  if (known) return known[1];
  const plain = host.replace(/^www\./, "");
  return isSite(plain) ? plain : null;
}
const isSite = (v: string) => v.length <= 40 && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(v);

/** What this page says about where they came from: an invite, then the link's tag, then the site before. Null when it says nothing. */
export function sourceOf(o: { path: string; params: URLSearchParams; referrer?: string | null; host?: string | null }): string | null {
  if (/^\/(api|auth|oauth|login|\.well-known)(\/|$)/.test(o.path)) return null;
  if (o.path.startsWith("/journey/")) return INVITE;
  const utm = o.params.get("utm_source"), medium = o.params.get("utm_medium");
  return cleanSource(o.params.get("from")) ?? cleanSource(utm && medium && Object.hasOwn(DETAILS, medium.toLowerCase()) ? `${utm}-${medium}` : utm) ?? fromReferrer(o.referrer, o.host);
}

/** The cookie comes back from their browser, so it is checked again before it is kept. */
export function readSource(v: string | null | undefined): string | null {
  if (!v) return null;
  return v === INVITE || v === DIRECT || isSite(v) ? v : cleanSource(v);
}

/** "instagram-dm-a" as the admin shows it: "Instagram DM A". */
export function sourceName(v: string): string {
  if (v === INVITE) return "Trip invite";
  if (v === DIRECT) return "Direct";
  if (isSite(v)) return v;
  const [channel, ...rest] = v.split("-");
  return [CHANNELS[channel] ?? channel, ...rest.map((p) => DETAILS[p] ?? p.toUpperCase())].join(" ");
}

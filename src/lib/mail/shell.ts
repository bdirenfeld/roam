/**
 * The look every email from Roam shares (24 Dec 2026, as mocked): Roam's dark bar with the icon and what Roam is,
 * a white box, one button. Brennan's words on the plain ones: "gives no context about it's coming from an app".
 * Written for email apps: tables and inline styles only, and a dark ground under anything with white words.
 */
const INK = "#1A1A2E", SOFT = "#6B6B7B";
const FONT = "font-family:'DM Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
export const ICON = "https://planwithroam.com/icons/icon-192.png";
export const SITE = "planwithroam.com";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One dark pill. `url` is ours, never the reader's. */
export const mailButton = (label: string, url: string) =>
  `<p style="margin:18px 0 0"><a href="${esc(url)}" style="display:block;text-align:center;background:${INK};color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 20px;border-radius:99px">${esc(label)}</a></p>`;

/** A trip's photo with its name and dates over it. The dark ground keeps the words readable where the photo is dropped. */
export function tripCard(t: { name: string; dates?: string | null; cover?: string | null }): string {
  const cover = t.cover && /^https:\/\//.test(t.cover) ? t.cover.replace(/["'()\\\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`) : null;
  return `<div style="margin-top:16px;border-radius:14px;overflow:hidden;background:${INK}${cover ? ` url('${cover}') center/cover` : ""}">` +
    `<div style="padding:${cover ? 96 : 18}px 16px 14px;background:linear-gradient(rgba(0,0,0,0) 30%,rgba(0,0,0,.65))">` +
    `<div style="color:#ffffff;font-size:20px;font-weight:700;line-height:1.25">${esc(t.name)}</div>` +
    (t.dates ? `<div style="color:#ffffff;opacity:.9;font-size:14px">${esc(t.dates)}</div>` : "") + `</div></div>`;
}

/** `preview` is the line an inbox shows under the subject; `inner` and `foot` are HTML the caller has already escaped. */
export function mailShell(o: { preview: string; inner: string; foot: string }): string {
  return `<div style="background:#F5F4F1;padding:0 0 22px">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preview)}</div>` +
    `<div style="max-width:480px;margin:0 auto;${FONT};color:${INK};line-height:1.5">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${INK}"><tr><td style="padding:14px 18px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0"><tr>` +
    `<td><img src="${ICON}" width="30" height="30" alt="" style="display:block;border-radius:8px;border:1px solid rgba(255,255,255,.25)"></td>` +
    `<td style="padding-left:10px;${FONT};font-size:19px;font-weight:700;color:#ffffff">Roam</td>` +
    `<td style="padding-left:10px;${FONT};font-size:13.5px;color:#C9C9D2">Trip planner</td>` +
    `</tr></table></td></tr></table>` +
    `<div style="padding:16px 14px 0"><div style="background:#ffffff;border:1px solid #E3E2E6;border-radius:16px;padding:20px 18px">${o.inner}</div>` +
    `<p style="margin:14px 6px 0;font-size:12.5px;color:${SOFT}">${o.foot}</p></div></div></div>`;
}

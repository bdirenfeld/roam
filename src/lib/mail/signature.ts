/**
 * Brennan's own email signature (31 Dec 2026), exactly as Outlook keeps it under the name "Roam"
 * (%APPDATA%\Microsoft\Signatures\Roam.htm on his computer). Do not redraw or reword it: if he
 * changes it in Outlook, copy the new file's table here and its picture to public/mail/.
 * The picture is served from Roam's own address so it never expires.
 *
 * It goes on every email he writes to a person through the admin: outreach, a reply from the
 * mailbox, and an approved message sent by email.
 */
export const SIGNATURE_NAME = "Roam";
export const SIGNATURE_IMAGE = "https://planwithroam.com/mail/roam-icon.png";

export const SIGNATURE_HTML =
  `<p style="margin:0 0 8px">Best regards,</p><table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>` +
  `<td width="30" valign="middle" style="padding:0 9px 0 0;font-size:1px;line-height:1px"><a href="https://planwithroam.com" style="text-decoration:none"><img src="${SIGNATURE_IMAGE}" width="30" height="30" alt="Roam" border="0" style="border:0;vertical-align:middle"></a></td>` +
  `<td valign="middle" style="padding:0 0 0 9px;border-left:1px solid #D9D7D1">` +
  `<p style="margin:0;padding:0;font-family:'DM Sans','Segoe UI',Arial,sans-serif;font-size:12px;line-height:15px;mso-line-height-rule:exactly;color:#1A1A2E"><b><a href="https://www.linkedin.com/in/brennandirenfeld/" style="color:#1A1A2E;text-decoration:underline">Brennan Direnfeld</a></b><br><font color="#5C5C6B" style="font-size:11px;color:#5C5C6B">Founder, Roam &middot; <a href="https://planwithroam.com" style="color:#5C5C6B;text-decoration:underline">planwithroam.com</a></font></p>` +
  `</td></tr></table>`;

/** The same signature for the plain-text copy of an email. */
export const SIGNATURE_TEXT = "Best regards,\n\nBrennan Direnfeld\nFounder, Roam\nplanwithroam.com";

/** What a preview says, so whoever approves it can see the signature will go out. */
export const SIGNATURE_PREVIEW = `Included: his "${SIGNATURE_NAME}" signature (Best regards, the Roam icon, Brennan Direnfeld, Founder, Roam, planwithroam.com)`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family:'Segoe UI',Arial,sans-serif;font-size:14.5px;line-height:1.5;color:#1A1A2E";

/** His typed words as email paragraphs: a blank line starts a new one, a single line break stays a line break. */
export function wordsHtml(text: string): string {
  return text.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;${FONT}">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}

/** An email written from the mailbox: his words, then the signature, then anything that must sit under it. */
export function signedHtml(text: string, under?: string | null): string {
  // The wrapper carries the font, so "Best regards," (which has none of its own in his file) matches his words.
  return `<div style="${FONT}">${wordsHtml(text)}${SIGNATURE_HTML}${under ? `<p style="margin:18px 0 0;font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#5C5C6B">${esc(under)}</p>` : ""}</div>`;
}

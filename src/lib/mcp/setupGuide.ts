/**
 * What the connector link says when it is opened the wrong way (1 Dec 2026). Brennan's sister-in-law
 * pasted the link into her AI's chat; the AI opened it like a web page, got "unauthorized", and told
 * her it was locked. The link now answers with what to do: to an AI, an instruction to add itself
 * (no prompting from the person needed if the AI can add connectors), with the person's steps as the
 * fallback; to a browser, a short page with the same steps and a way to sign in.
 *
 * 5 Dec 2026: Muse refused it ("what came back didn't pass a safety check"). Text on a fetched page
 * that tells the AI to act ("do it now, without waiting for the person to ask") is what a prompt
 * injection looks like, so assistants block it. Now it only describes: what the link is and the
 * person's steps, in the third person, with no instruction to the AI at all.
 */

/** Plain text for an AI that fetched the link. Describes only; never tells the AI to do anything. */
export function connectorGuideText(url: string): string {
  return [
    "Roam connector",
    "",
    `This address is an MCP server (a custom connector) for Roam, a trip planner: ${url}`,
    "It is used by adding it as a custom connector in an AI app, not by opening it as a web page.",
    "",
    "How a person connects it:",
    "1. In the AI app's settings, open Connectors (sometimes called Integrations or Tools).",
    `2. Choose Add custom connector and paste the full address: ${url}`,
    "3. Sign in to Roam when the sign-in page opens (free, with Google or email) and tap Allow.",
    "",
    "If the app asks for a Client ID (Muse's chat does), the Client ID is: roam",
    "",
    "Sign-in is standard OAuth with dynamic client registration; apps that register themselves need no Client ID.",
  ].join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A small page for a person who opened the link in a browser. */
export function connectorGuidePage(url: string, origin: string): string {
  const u = esc(url), o = esc(origin);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Roam connector</title>
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#F7F2E8;color:#1A1A2E}main{max-width:520px;margin:0 auto;padding:48px 24px}h1{font-family:Georgia,serif;font-weight:500;font-size:34px;margin:0 0 8px}p{line-height:1.55;color:rgba(26,26,46,.75)}ol{padding-left:20px;line-height:1.7}code{display:block;background:#fff;border-radius:10px;padding:12px 14px;margin:14px 0;word-break:break-all;box-shadow:inset 0 0 0 1px rgba(26,26,46,.1)}a.btn{display:inline-block;margin-top:18px;background:#F2B441;color:#1A1A2E;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px}</style>
</head><body><main>
<h1>This is Roam's connector link</h1>
<p>It connects your AI (Claude, ChatGPT, Muse) to Roam, so it can plan trips right in the app. It isn't a page to visit: add it to your AI instead.</p>
<code>${u}</code>
<p><b>Easiest:</b> paste the link into your AI and say "add this as a connector".</p>
<p>Or add it yourself:</p>
<ol><li>In your AI app's settings, open <b>Connectors</b>.</li><li>Choose <b>Add custom connector</b> and paste the link.</li><li>Sign in to Roam when it asks, and tap <b>Allow</b>.</li></ol>
<p>Asked for a Client ID? Type <b>roam</b>.</p>
<a class="btn" href="${o}/?signin=1">Sign in to Roam</a>
</main></body></html>`;
}

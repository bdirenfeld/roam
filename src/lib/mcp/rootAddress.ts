/**
 * The connector at the bare address (5 Dec 2026). People type "roam-roan.vercel.app" into Muse's
 * Add connector box, not ".../api/mcp". The front page answered Muse's POST with HTML, so Muse found
 * no sign-in and fell back to asking for a Client ID, which nobody has. The middleware now hands an
 * app's call at "/" to /api/mcp, which answers 401 with the sign-in address like it does at its own
 * path. A browser opening the front page, and the page's own form posts (Next's server actions carry
 * a `next-action` header), still get the front page.
 *
 * Edge-safe: no Node imports, because middleware runs on the edge.
 */
export function connectorCallAtRoot(method: string, path: string, headers: { get(name: string): string | null }): boolean {
  if (path !== "/") return false;
  if (headers.get("next-action")) return false;
  const m = method.toUpperCase();
  if (m === "POST" || m === "DELETE") return !(headers.get("content-type") ?? "").includes("form");
  if (m === "OPTIONS") return true;
  // An MCP client opening its event stream; a browser always asks for text/html.
  if (m === "GET") {
    const accept = headers.get("accept") ?? "";
    return accept.includes("text/event-stream") && !accept.includes("text/html");
  }
  return false;
}

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClient, issueCode, lockRedirect } from "@/lib/mcp/store";
import { originOf, redirectAllowed } from "@/lib/mcp/oauth";

// The connector's sign-in page (28 Nov 2026). Claude sends you here; signed in to Roam, you
// see one question, "Let Claude plan your trips in Roam?", and Allow sends Claude back a
// one-time code. Signed out, you sign in first and land back here.

type Params = { client_id: string; redirect_uri: string; code_challenge: string; state: string | null; unlocked: boolean };

async function check(p: URLSearchParams | FormData): Promise<{ ok: Params; name: string } | { error: string }> {
  const get = (k: string) => { const v = p.get(k); return typeof v === "string" ? v : null; };
  const clientId = get("client_id"), redirectUri = get("redirect_uri"), challenge = get("code_challenge");
  if (get("response_type") !== "code" || !clientId || !redirectUri || !challenge) return { error: "This sign-in link is incomplete." };
  if ((get("code_challenge_method") ?? "S256") !== "S256") return { error: "This sign-in link is not supported." };
  const client = await getClient(createAdminClient(), clientId);
  if (!client || !redirectAllowed(client, redirectUri)) return { error: "This app isn't registered with Roam." };
  return { ok: { client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, state: get("state"), unlocked: !client.redirect_uris.length }, name: client.name || "Claude" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function page(body: string, status = 200) {
  return new NextResponse(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Roam</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400..700&display=swap">
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#FAF8F4;font-family:"DM Sans",system-ui,sans-serif;color:#1A1A2E}
.c{width:min(380px,calc(100% - 40px));background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 8px 30px rgba(26,26,46,.08)}
h1{font-size:22px;margin:0 0 8px}p{font-size:14.5px;line-height:1.5;color:rgba(26,26,46,.7);margin:0 0 18px}
button{width:100%;border:0;border-radius:99px;padding:13px;font:600 15px "DM Sans",sans-serif;cursor:pointer}
.y{background:#1A1A2E;color:#fff;margin-bottom:10px}.n{background:#F2F2F5;color:#1A1A2E}</style></head><body><div class="c">${body}</div></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" } });
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const v = await check(url.searchParams);
  if ("error" in v) return page(`<h1>Can't connect</h1><p>${esc(v.error)}</p>`, 400);
  const user = await getAuthUser(await createClient());
  if (!user) {
    // Sign in first; the sign-in brings you back to this exact link (auth/callback reads the cookie).
    (await cookies()).set("auth_redirect_next", `${url.pathname}${url.search}`, { path: "/", maxAge: 60 * 15, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    return NextResponse.redirect(new URL("/?signin=1", originOf(req)));
  }
  const { unlocked: _u, ...fields } = v.ok;
  void _u;
  const hidden = Object.entries({ ...fields, response_type: "code", code_challenge_method: "S256" })
    .filter(([, x]) => x != null).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(String(x))}">`).join("");
  return page(`<h1>Let ${esc(v.name)} plan your trips?</h1>
<p>${esc(v.name)} will be able to see, plan and change your Roam trips as you${user.email ? ` (${esc(user.email)})` : ""}. You can disconnect it from ${esc(v.name)} at any time.</p>
<p style="font-size:12.5px">You'll go back to ${esc(new URL(v.ok.redirect_uri).host)}.</p>
<form method="post">${hidden}<button class="y" name="decision" value="allow">Allow</button><button class="n" name="decision" value="deny">Cancel</button></form>`);
}

export async function POST(req: NextRequest) {
  // Only this page may post here: the session cookie is SameSite=Lax, and the origin must match.
  const origin = originOf(req);
  if (req.headers.get("origin") && req.headers.get("origin") !== origin) return page("<h1>Can't connect</h1><p>Open the link from Claude again.</p>", 403);
  const form = await req.formData();
  const v = await check(form);
  if ("error" in v) return page(`<h1>Can't connect</h1><p>${esc(v.error)}</p>`, 400);
  const back = new URL(v.ok.redirect_uri);
  if (v.ok.state) back.searchParams.set("state", v.ok.state);
  if (form.get("decision") !== "allow") {
    back.searchParams.set("error", "access_denied");
    return NextResponse.redirect(back, 303);
  }
  const user = await getAuthUser(await createClient());
  if (!user) return page("<h1>Signed out</h1><p>Sign in to Roam, then connect again from Claude.</p>", 401);
  if (v.ok.unlocked) await lockRedirect(createAdminClient(), v.ok.client_id, v.ok.redirect_uri);
  const code = await issueCode(createAdminClient(), { clientId: v.ok.client_id, userId: user.id, redirectUri: v.ok.redirect_uri, challenge: v.ok.code_challenge });
  if (!code) return page("<h1>Something went wrong</h1><p>Try connecting again.</p>", 500);
  back.searchParams.set("code", code);
  return NextResponse.redirect(back, 303);
}

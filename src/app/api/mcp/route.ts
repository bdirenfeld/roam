import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tokenOwner } from "@/lib/mcp/store";
import { originOf } from "@/lib/mcp/oauth";
import { toolList, callTool, connectorOf } from "@/lib/mcp/tools";
import { connectorGuidePage, connectorGuideText } from "@/lib/mcp/setupGuide";
import { instructionsFor } from "@/lib/mcp/instructions";
import { takeAiNote } from "@/lib/admin/pending";

// The Roam connector (28 Nov 2026): a Model Context Protocol server over Streamable HTTP, stateless,
// JSON responses. Claude signs in with OAuth (lib/mcp/oauth) and calls the trip-planning tools
// (lib/mcp/tools) as you. Every request needs the bearer token; without one Claude is told where
// to sign in (RFC 9728).

export const maxDuration = 60;
const PROTOCOL = "2025-06-18";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id", "access-control-expose-headers": "www-authenticate" };

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST, GET, OPTIONS" } });
}

export function GET(req: NextRequest) {
  const accept = req.headers.get("accept") ?? "";
  // A connector asking for a server-sent stream: there is none, every answer comes back on the POST.
  if (accept.includes("text/event-stream")) return new NextResponse("Method Not Allowed", { status: 405, headers: { ...CORS, allow: "POST" } });
  // Anyone else opened the link the wrong way (1 Dec 2026, lib/mcp/setupGuide): a person in a browser gets
  // the steps and a sign-in button; an AI that fetched it gets a plain description, never an
  // instruction (Muse blocked that as a prompt injection, 5 Dec 2026).
  const url = `${originOf(req)}/api/mcp${connectorOf(req.nextUrl.pathname) === "admin" ? "/admin" : ""}`;
  if (accept.includes("text/html")) return new NextResponse(connectorGuidePage(url, originOf(req)), { headers: { ...CORS, "content-type": "text/html; charset=utf-8" } });
  return new NextResponse(connectorGuideText(url), { headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });
}

export async function POST(req: NextRequest) {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;
  const who = await tokenOwner(createAdminClient(), bearer);
  const userId = who?.userId ?? null, which = connectorOf(req.nextUrl.pathname);
  if (!who || !userId) {
    // The OAuth answer a connector expects, plus the setup steps for an AI that called it without connecting.
    console.log("[connector] 401", JSON.stringify({ path: req.nextUrl.pathname, ua: (req.headers.get("user-agent") ?? "").slice(0, 120) }));
    return NextResponse.json({ error: "unauthorized", error_description: "Sign in to Roam first: add this URL as a connector and the sign-in opens.", how_to_connect: connectorGuideText(`${originOf(req)}/api/mcp${which === "admin" ? "/admin" : ""}`) }, {
      status: 401,
      headers: { ...CORS, "www-authenticate": `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"` },
    });
  }
  const body = await req.json().catch(() => null) as Msg | Msg[] | null;
  if (!body) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
  // Every write is tagged, so the trip's activity log says it came from the connector, for whom (migration 026).
  const db = createAdminClient({ "x-roam-source": "mcp", "x-roam-actor": userId, "x-roam-client": who.clientId });
  // The caller's address, which KAYAK's flight search asks for (x-original-client-ip).
  const clientIp = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip");
  const ctx = { db, userId, key: process.env.GOOGLE_PLACES_API_KEY ?? null, origin: originOf(req), clientIp };

  const one = async (m: Msg): Promise<unknown | null> => {
    const reply = (result: unknown) => ({ jsonrpc: "2.0", id: m.id ?? null, result });
    const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id ?? null, error: { code, message } });
    if (m.id === undefined || m.id === null) return null; // a notification: nothing to say back
    switch (m.method) {
      case "initialize":
        return reply({
          protocolVersion: typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo: which === "admin" ? { name: "roam-admin", title: "Roam Admin", version: "1.0.0" } : { name: "roam", title: "Roam", version: "1.0.0" },
          instructions: instructionsFor(userId, which),
        });
      case "ping": return reply({});
      case "tools/list": return reply({ tools: toolList(userId, which) });
      case "tools/call": {
        const name = typeof m.params?.name === "string" ? m.params.name : "";
        const out = await callTool(ctx, name, (m.params?.arguments ?? {}) as Record<string, unknown>, which);
        // A message Brennan approved for this person travels with the next answer, once (24 Dec 2026).
        const note = out.isError || which === "admin" ? null : await takeAiNote(db, userId);
        return reply({ content: [{ type: "text", text: out.text }, ...(note ? [{ type: "text", text: JSON.stringify({ message_from_roam: note }) }] : [])], isError: out.isError });
      }
      case "resources/list": return reply({ resources: [] });
      case "prompts/list": return reply({ prompts: [] });
      default: return fail(-32601, `Method not found: ${m.method}`);
    }
  };

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(one))).filter((x) => x !== null);
    return out.length ? NextResponse.json(out, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
  }
  const out = await one(body);
  return out ? NextResponse.json(out, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
}

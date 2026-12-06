import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tokenOwner } from "@/lib/mcp/store";
import { originOf } from "@/lib/mcp/oauth";
import { toolList, callTool } from "@/lib/mcp/tools";
import { connectorGuidePage, connectorGuideText } from "@/lib/mcp/setupGuide";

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
  const url = `${originOf(req)}/api/mcp`;
  if (accept.includes("text/html")) return new NextResponse(connectorGuidePage(url, originOf(req)), { headers: { ...CORS, "content-type": "text/html; charset=utf-8" } });
  return new NextResponse(connectorGuideText(url), { headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });
}

export async function POST(req: NextRequest) {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;
  const who = await tokenOwner(createAdminClient(), bearer);
  const userId = who?.userId ?? null;
  if (!who || !userId) {
    // The OAuth answer a connector expects, plus the setup steps for an AI that called it without connecting.
    console.log("[connector] 401", JSON.stringify({ path: req.nextUrl.pathname, ua: (req.headers.get("user-agent") ?? "").slice(0, 120) }));
    return NextResponse.json({ error: "unauthorized", error_description: "Sign in to Roam first: add this URL as a connector and the sign-in opens.", how_to_connect: connectorGuideText(`${originOf(req)}/api/mcp`) }, {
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
          serverInfo: { name: "roam", title: "Roam", version: "1.0.0" },
          instructions: "Roam is the user's family travel planner. Use list_trips and get_trip to see a trip, create_trip to start one, then add_places, add_stay, add_flight, add_car_rental, add_travel and add_note to fill its days; update_card and remove_card to change it. Any real place (restaurant, sight, beach, shop, hotel, tour) goes in with add_places or add_stay so it gets its photo, map pin and hours; a cruise goes in with add_cruise (boarding, every port of call, sea days, disembarking: never notes); tours, shore excursions and classes with add_tour (also for search_tours picks); a walk or free time somewhere (explore the waterfront, the market, a district, a beach) goes in with add_places for that place, so it is an activity with a photo and a pin. A meal ashore or out (lunch, dinner, a drink) is a real restaurant you recommend near where they will be (find_places, then add_places): never a 'lunch' or 'dinner' note. Getting from one place to another (to the airport, the station, the hotel) is add_travel, a travel card with its route and time: never a note. A trip may have guides (get_trip lists them: the cruise line’s excursion booklet, a host’s house guide or message): plan from those first, since they are what the traveller was actually offered; get_guide gives one in full with the exact call to add each tip, and add_guide keeps a guide the user pastes to you. For excursion ideas on a cruise (or tour ideas anywhere), you may read the cruise line's or operator's own excursion list: suggest 2 or 3 per port with add_tour and no date, so they sit on the trip's map as ideas and never look booked; describe them in your own words, never copied. A tour's card gets a real description (what you do, how long, where it meets) and a photo; look them up on the operator's page if you don't have them. Never add a note unless the user asks for one in their own words (add_note refuses otherwise). Times go in the time fields, never in titles; booked is a field, never written in notes. During a trip, get_today gives today's and tomorrow's plan and heads_up (a stop closed or opening late, a flight, checking in or out, rain, the last day). Roam can't message the user, so the reminding is yours: once a trip is under way, check get_today each morning and the evening before (on a schedule, if you can run one; otherwise whenever the user next talks to you), pass the user's local date, and tell them anything in heads_up plus the day's first plan, briefly. Roam does not track booking deadlines (tickets on sale, flights opening, book-by dates): if you can add events to the user's calendar, put a reminder there; otherwise tell the user the date. Prices go on cards (cost, paid_total) and in set_budget, never only in notes; read them back with get_budget. Bookings made outside Roam: when the user gives you a confirmation (pasted, or found in their email if you can read it, e.g. \"find my bookings for this trip\"), call get_trip first and match it to the card already there (same flight number and date, same hotel and check-in, same car pick-up), then update_card that card with booked: true, confirmation, paid_total and currency (the amount actually charged; if only a deposit was paid, use that and say what is still owed), and fix its dates or times if the booking differs. Add the seller (Expedia, Vrbo, the airline) to the card's notes, keeping what is there. A flight is one card however many are flying: pass passengers (every traveller on the confirmation, name and seat) to add_flight or update_card, and each gets their own boarding pass on it; never put names or seats in notes or booked in a title. Add a new card only when nothing on the trip matches; if two cards could match, ask the user which. Dates are YYYY-MM-DD, times HH:MM in the place's local time; leave end_time out and the app's usual length is used. Read the trip back with get_trip after big changes, and act on any warnings a tool returns. To share a trip with family or friends, share_trip emails each address Roam's invite with the trip's link (no account needed to open it): only addresses the user gave you, read back and confirmed first, since it sends real email; get_sharing shows who already has it. When the planning is done, give the user the trip's app_url (from create_trip, get_trip or list_trips) exactly as returned, so they can open their trip in the Roam app.",
        });
      case "ping": return reply({});
      case "tools/list": return reply({ tools: toolList() });
      case "tools/call": {
        const name = typeof m.params?.name === "string" ? m.params.name : "";
        const out = await callTool(ctx, name, (m.params?.arguments ?? {}) as Record<string, unknown>);
        return reply({ content: [{ type: "text", text: out.text }], isError: out.isError });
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

import { NextRequest, NextResponse } from "next/server";
import { originOf, resourceMetadata } from "@/lib/mcp/oauth";

// Where Claude learns how to sign in to the Roam connector (lib/mcp/oauth).
export function GET(req: NextRequest) {
  console.log("[connector] metadata", JSON.stringify({ path: req.nextUrl.pathname, ua: (req.headers.get("user-agent") ?? "").slice(0, 120) }));
  return NextResponse.json(resourceMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}

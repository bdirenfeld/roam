import { NextRequest, NextResponse } from "next/server";
import { originOf, serverMetadata } from "@/lib/mcp/oauth";

// The connector's OAuth endpoints (lib/mcp/oauth).
export function GET(req: NextRequest) {
  console.log("[connector] metadata", JSON.stringify({ path: req.nextUrl.pathname, ua: (req.headers.get("user-agent") ?? "").slice(0, 120) }));
  return NextResponse.json(serverMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}

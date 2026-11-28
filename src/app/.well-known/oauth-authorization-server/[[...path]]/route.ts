import { NextRequest, NextResponse } from "next/server";
import { originOf, serverMetadata } from "@/lib/mcp/oauth";

// The connector's OAuth endpoints (lib/mcp/oauth).
export function GET(req: NextRequest) {
  return NextResponse.json(serverMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}

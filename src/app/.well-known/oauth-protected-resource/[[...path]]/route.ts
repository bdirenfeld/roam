import { NextRequest, NextResponse } from "next/server";
import { originOf, resourceMetadata } from "@/lib/mcp/oauth";

// Where Claude learns how to sign in to the Roam connector (lib/mcp/oauth).
export function GET(req: NextRequest) {
  return NextResponse.json(resourceMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}

import { NextRequest, NextResponse } from "next/server";
import { underQuota, quotaExceeded, QUOTA } from "@/lib/api/guard";
import { createClient } from "@/lib/supabase/server";
import { importGooglePlace } from "@/lib/places/importPlace";
import { getAuthUser } from "@/lib/supabase/authUser";

interface Defaults {
  type: string;
  sub_type: string;
}

interface ImportedEntry {
  place_id: string;
  google_place_id: string;
  title: string;
  created: boolean;
}

interface FailureEntry {
  google_place_id: string;
  reason: string;
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await underQuota(supabase, "bulkImport", QUOTA.bulkImport))) return quotaExceeded("imports");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Body must be an object" }, { status: 400 });
  }

  const { google_place_ids, defaults } = body as { google_place_ids?: unknown; defaults?: unknown };

  if (!Array.isArray(google_place_ids)) {
    return NextResponse.json({ error: "google_place_ids must be an array" }, { status: 400 });
  }
  if (google_place_ids.length === 0) {
    return NextResponse.json({ error: "google_place_ids cannot be empty" }, { status: 400 });
  }
  if (google_place_ids.length > 50) {
    return NextResponse.json({ error: "google_place_ids cannot exceed 50 entries" }, { status: 400 });
  }
  if (!google_place_ids.every((id) => typeof id === "string" && id.length > 0)) {
    return NextResponse.json({ error: "each google_place_id must be a non-empty string" }, { status: 400 });
  }

  let parsedDefaults: Defaults | null = null;
  if (defaults !== undefined) {
    if (!defaults || typeof defaults !== "object" || Array.isArray(defaults)) {
      return NextResponse.json({ error: "defaults must be an object" }, { status: 400 });
    }
    const d = defaults as Record<string, unknown>;
    if (typeof d.type !== "string" || d.type.length === 0 ||
        typeof d.sub_type !== "string" || d.sub_type.length === 0) {
      return NextResponse.json(
        { error: "defaults must include type and sub_type as non-empty strings" },
        { status: 400 },
      );
    }
    parsedDefaults = { type: d.type, sub_type: d.sub_type };
  }

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    console.error("[bulk-import] GOOGLE_PLACES_API_KEY is not configured");
    return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  }

  const imported: ImportedEntry[] = [];
  const failures: FailureEntry[] = [];

  // The same import the Roam connector uses (lib/places/importPlace, 28 Nov 2026).
  for (const googlePlaceId of google_place_ids as string[]) {
    const r = await importGooglePlace(supabase, user.id, googlePlaceId, apiKey, parsedDefaults);
    if ("reason" in r) {
      failures.push(r);
      console.log("[bulk-import]", { user_id: user.id, google_place_id: googlePlaceId, outcome: "failed", reason: r.reason });
      continue;
    }
    imported.push({ place_id: r.place_id, google_place_id: googlePlaceId, title: r.title, created: r.created });
    console.log("[bulk-import]", { user_id: user.id, google_place_id: googlePlaceId, outcome: r.created ? "created" : "reused" });
  }

  return NextResponse.json({ imported, failures });
}

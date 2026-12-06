import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireUser, underQuota, quotaExceeded, QUOTA } from "@/lib/api/guard";
import { overBudget, addSpend } from "@/lib/api/spend";
import { createAdminClient } from "@/lib/supabase/admin";
import { readGuide, GuideReadError, type GuideSource } from "@/lib/guides/read";

// Guides (6 Dec 2026): a cruise booklet, a house guide or a host's message,
// read once by Claude and kept on the trip. A 68-page booklet is a long read.
export const maxDuration = 180;

const IMAGE = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;

export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const { supabase, user } = gate;

  let tripId: string | null = null;
  let src: GuideSource | null = null;
  let sourceName: string | null = null;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const body = await req.json();
      tripId = typeof body.trip_id === "string" ? body.trip_id : null;
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (text) { src = { kind: "text", text }; sourceName = "Pasted message"; }
    } else {
      const form = await req.formData();
      tripId = form.get("trip_id") as string | null;
      const file = form.get("file") as File | null;
      if (file) {
        const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
        if (file.type === "application/pdf") src = { kind: "pdf", base64 };
        else if ((IMAGE as readonly string[]).includes(file.type)) src = { kind: "image", base64, mime: file.type as (typeof IMAGE)[number] };
        else return NextResponse.json({ error: "Upload a PDF or a photo." }, { status: 400 });
        sourceName = file.name;
      }
    }
  } catch {
    return NextResponse.json({ error: "Couldn't read that upload." }, { status: 400 });
  }
  if (!tripId || !src) return NextResponse.json({ error: "Nothing to read." }, { status: 400 });

  // Yours to add to: RLS shows a guest the trip too, so check the owner.
  const { data: trip } = await supabase.from("trips").select("id, user_id, title, destination, start_date, end_date").eq("id", tripId).maybeSingle();
  if (!trip || trip.user_id !== user.id) return NextResponse.json({ error: "Only the trip's owner can add a guide." }, { status: 403 });

  if (!(await underQuota(supabase, "readGuide", QUOTA.readGuide))) return quotaExceeded("reading guides");
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Reading guides isn't set up." }, { status: 500 });
  let spendDb: ReturnType<typeof createAdminClient> | null = null;
  try { spendDb = createAdminClient(); } catch { spendDb = null; }
  if (await overBudget(spendDb)) return NextResponse.json({ error: "Reading guides is paused until tomorrow." }, { status: 503 });

  try {
    const out = await readGuide(new Anthropic({ apiKey }), src, trip);
    await addSpend(spendDb, "read guide", out.usage as never, out.model);
    const title = out.title ?? (src.kind === "text" ? "Message from your host" : sourceName?.replace(/\.[a-z]+$/i, "") ?? "Guide");
    const { data, error } = await supabase.from("trip_guides")
      .insert({ trip_id: trip.id, user_id: user.id, title, source: src.kind === "text" ? "text" : "file", source_name: sourceName, content: out.content })
      .select("*").single();
    if (error) throw error;
    return NextResponse.json({ guide: data });
  } catch (err) {
    console.error("[guides]", err instanceof Error ? err.message : err);
    const msg = err instanceof GuideReadError ? err.message : "Couldn't read that guide. Try again, or paste the text.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

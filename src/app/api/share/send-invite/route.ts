import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createShareLink } from "@/lib/share-actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { FROM_DEFAULT, inviteMail, recordInvite, sendInviteMail } from "@/lib/invites/send";
import { loadInviteSummary } from "@/lib/invites/summary";

/**
 * Send a journey invite by email.
 *
 * "Type an address, press send, it's sent" — no mail client, no compose
 * window. That needs a mail provider, so this route reports honestly when
 * one isn't configured (`{ sent: false, reason: "no-provider" }`) and the
 * caller falls back to composing locally rather than pretending an email
 * left the building.
 *
 * To turn real sending on: set RESEND_API_KEY (and optionally
 * SHARE_FROM_EMAIL, default onboarding@resend.dev which needs no domain
 * verification and is fine for a handful of invites).
 */
/**
 * Is sending actually configured in THIS deployment? Answers without sending
 * anything, because "press send and see whether Outlook opens" is a poor way
 * to debug an environment variable. Reports only whether the key is present
 * and which sender is in use — never the key itself.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  return NextResponse.json({
    configured: !!process.env.RESEND_API_KEY,
    from: process.env.SHARE_FROM_EMAIL ?? FROM_DEFAULT,
  });
}

export async function POST(request: NextRequest) {
  const { trip_id: tripId, email } = (await request.json()) as {
    trip_id?: string;
    email?: string;
  };

  if (!tripId || !email) {
    return NextResponse.json({ error: "trip_id and email required" }, { status: 400 });
  }
  // Deliberately loose: the mail provider is the real validator, and a
  // rejected address should read as "that didn't send", not a form error.
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return NextResponse.json({ error: "That doesn't look like an email address." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // RLS: only the owner can read their own trip row, so this doubles as the
  // ownership check — a guest gets no row and no invite.
  const { data: trip } = await supabase
    .from("trips")
    .select("id, title, share_token, start_date, end_date, destination, cover_image_url")
    .eq("id", tripId)
    .single();
  if (!trip) return NextResponse.json({ error: "Journey not found" }, { status: 404 });

  const token = trip.share_token ?? (await createShareLink(tripId));
  const origin = request.nextUrl.origin;
  const url = `${origin}/journey/${token}`;

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    // Nothing is broken — the caller composes locally instead.
    return NextResponse.json({ sent: false, reason: "no-provider", url });
  }

  const senderName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    user.email ??
    "Someone";
  const mail = inviteMail({
    to: email, url, senderName, senderEmail: user.email, journey: trip.title ?? "a journey",
    start: trip.start_date, end: trip.end_date, from: process.env.SHARE_FROM_EMAIL ?? FROM_DEFAULT,
    cover: trip.cover_image_url, summary: await loadInviteSummary(supabase, tripId, trip.destination),
  });
  const sent = await sendInviteMail(key, mail);
  if (!sent.ok) {
    return NextResponse.json({ sent: false, reason: "provider-error", detail: sent.detail, url }, { status: 502 });
  }
  // Only a send that actually left is recorded, so the list is "who I have
  // emailed", not "who I have typed" (Brennan's call, 19 Sep 2026).
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) await recordInvite(createAdminClient(), tripId, email, user.id);
  return NextResponse.json({ sent: true, url });
}

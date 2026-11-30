import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe/server";
import { PLANS, PRICE_CURRENCY, PASS_PATH, isPlan, unlimited } from "@/lib/paywall/allowance";

// Creates a Stripe Checkout session for the signed-in user and 303-redirects to Stripe-hosted Checkout.
// `?plan=trip` (C$29.95, one more journey) or `?plan=year` (C$70, every journey for a year), from the
// paywall (components/trip/JourneyPaywall) or /pass. The plan rides on the session's metadata, which
// the webhook and /checkout/success read (lib/paywall/purchase). Apple Pay and Google Pay show on
// Stripe's page when they're on in the Stripe dashboard (Settings → Payment methods).
export async function GET(request: Request) {
  const url = new URL(request.url);
  const { origin } = url;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL("/?signin=1", origin));
  }

  const plan = url.searchParams.get("plan");
  if (!isPlan(plan)) return NextResponse.redirect(new URL(PASS_PATH, origin));

  // Unlimited already (the old unlock, or a year pass still running) → nothing to buy.
  const { data: profile } = await supabase
    .from("users")
    .select("has_paid, trip_credits, pass_until")
    .eq("id", user.id)
    .maybeSingle();

  if (unlimited(profile)) {
    return NextResponse.redirect(new URL("/trips", origin));
  }

  const p = PLANS[plan];
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    // client_reference_id is the purpose-built field for tying a Checkout
    // session back to our auth uid — the webhook reads it.
    client_reference_id: user.id,
    customer_email: user.email ?? undefined,
    metadata: { plan },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: PRICE_CURRENCY,
          unit_amount: p.cents,
          product_data: {
            name: p.name,
          },
        },
      },
    ],
    // /checkout/success confirms the payment with Stripe and applies it before the traveller lands,
    // so they never beat the webhook back to a paywall they just paid for. {CHECKOUT_SESSION_ID} is Stripe's template.
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout/cancelled`,
  });

  if (!session.url) {
    return NextResponse.redirect(new URL("/checkout/cancelled", origin));
  }

  return NextResponse.redirect(session.url, { status: 303 });
}

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getAuthUser } from '@/lib/supabase/authUser'
import { isPhone } from '@/lib/device'
import { tripAtRoot, tripDoor } from '@/lib/trips/door'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

const isConfigured =
  !!SUPABASE_URL &&
  SUPABASE_URL !== 'https://your-project-ref.supabase.co' &&
  !!SUPABASE_ANON_KEY

export async function updateSession(request: NextRequest) {
  // If Supabase isn't configured yet (dev setup) skip auth checks entirely
  if (!isConfigured) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    SUPABASE_URL!,
    SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: do not add logic between createServerClient and this call.
  // A stale session gets silently refreshed here. getClaims verifies the
  // token locally (no round trip to Supabase Auth) — see lib/supabase/authUser.
  const user = await getAuthUser(supabase)

  const { pathname } = request.nextUrl

  // Public paths — no auth required. The Stripe webhook is called by Stripe
  // with no user session and must pass through to its signature-verified
  // handler; bouncing it to /login would silently break all payment events.
  // `/journey/` is the guest claim link: it must be reachable logged-out (it
  // initiates OAuth itself, carrying the claim path as `next`), so a real
  // '/journey/' prefix match — NOT a bare '/journey' that could catch a future
  // '/journeys' — exempts it from the auth bounce.
  //
  // Payment is NOT gated here (24 Nov 2026). Signing in is this file's only
  // gate. The paywall is per journey: the first is free, and the database
  // trigger on `trips` refuses a second until `has_paid` (lib/paywall/allowance,
  // migration 021). Every page stays reachable, including a paid-for journey's
  // guests, who never pay.
  // `/guide.html` is the static quick-start guide in /public — linked from the
  // landing page and sent to people who can't log in yet, so it must be public.
  // `/sw.js` + `/offline.html` power offline mode and must load without auth,
  // or the service worker can never register from the logged-out landing page.
  // '/privacy' and '/terms' are public by law and for Google's OAuth review.
  // The Roam connector (lib/mcp, 28 Nov 2026) signs callers in itself: /api/mcp takes a bearer token,
  // /oauth/authorize sends a signed-out visitor to sign in and back, and the OAuth metadata,
  // registration and token endpoints are called by Claude with no Roam session at all.
  // Vercel's cron has no Roam session either; the route checks its secret.
  const publicPaths = ['/api/cron/', '/api/mcp', '/api/oauth/', '/.well-known/oauth-', '/oauth/authorize', '/login', '/auth', '/api/stripe/webhook', '/journey/', '/guide.html', '/sw.js', '/offline.html', '/privacy', '/terms', '/stop', '/api/stop']
  // `/` is the logged-out marketing front door — exempt by EXACT match only.
  // (Adding '/' to publicPaths would make every path startsWith('/') public.)
  // The page itself redirects authenticated visitors on to /trips.
  const isPublic = pathname === '/' || publicPaths.some((p) => pathname.startsWith(p))

  if (!user && !isPublic) {
    // Signed out on a page of the app (29 Nov 2026): the front door with sign-in open, and the page
    // kept in the cookie auth/callback reads, so signing in lands back on it. The link a connected
    // AI hands its user (/trips/<id>) must open that trip, not the trip list. /login used to drop it.
    // Build a fresh URL — do NOT clone request.nextUrl, which would carry over query params.
    const front = new URL('/', request.nextUrl.origin)
    front.searchParams.set('signin', '1')
    const res = NextResponse.redirect(front)
    if (pathname.startsWith('/') && !pathname.startsWith('//')) {
      res.cookies.set('auth_redirect_next', pathname, { path: '/', maxAge: 60 * 60, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
    }
    return res
  }

  // A trip's own address, opened by a browser: straight to its screen, before anything is drawn
  // (lib/trips/door). A tap inside the app asks for data, not a document, and the page answers it.
  const tripId = user && request.headers.get('sec-fetch-dest') === 'document' ? tripAtRoot(pathname) : null
  if (tripId) {
    const to = await tripDoor(supabase, tripId, isPhone(request.headers.get('user-agent'), request.headers.get('sec-ch-ua-mobile'))).catch(() => null)
    if (to) {
      const res = NextResponse.redirect(new URL(to, request.nextUrl.origin))
      supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
      return res
    }
  }

  return supabaseResponse
}

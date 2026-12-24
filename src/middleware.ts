import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { DEV_PREVIEW_PREFIX, devPreviewAllowed } from '@/app/dev/phone/devOnly'
import { SOURCE_COOKIE, SOURCE_DAYS, sourceOf } from '@/lib/signin/source'
import { connectorCallAtRoot } from '@/lib/mcp/rootAddress'

/** Where someone new came from, kept from their first page here until they have an account (lib/signin/source). */
export async function middleware(request: NextRequest) {
  const res = await route(request);
  const { pathname: path, searchParams: params, host } = request.nextUrl, page = request.method === 'GET' && (request.headers.get('sec-fetch-dest') ?? 'document') === 'document';
  // First touch wins, and someone signed in isn't new.
  if (!page || request.cookies.has(SOURCE_COOKIE) || request.cookies.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) return res;
  const source = sourceOf({ path, params, referrer: request.headers.get('referer'), host: request.headers.get('host') ?? host });
  if (source) res.cookies.set(SOURCE_COOKIE, source, { path: '/', maxAge: SOURCE_DAYS * 86400, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
  return res;
}

async function route(request: NextRequest): Promise<NextResponse> {
  // Public, local-only sample screens. These IDs can never identify UUID trips.
  const path = request.nextUrl.pathname;
  // An AI app pointed at the bare address gets the connector (lib/mcp/rootAddress).
  if (connectorCallAtRoot(request.method, path, request.headers)) {
    const target = request.nextUrl.clone(); target.pathname = '/api/mcp';
    return NextResponse.rewrite(target);
  }
  if (path === '/welcome') return NextResponse.next({ request });
  if (path === '/demo' || path.startsWith('/demo/')) return NextResponse.next({ request });
  if (path === '/api/places/photo' && request.nextUrl.searchParams.get('place_id')?.startsWith('demo-')) {
    const target = request.nextUrl.clone(); target.pathname = '/demo/photo';
    return NextResponse.rewrite(target);
  }
  if (/^\/trips\/landing-(?:sample|practice|italy|cruise|japan)(?:\/|$)/.test(path)) {
    const target = request.nextUrl.clone(); const pieces = path.split('/');
    target.pathname = '/demo';
    target.searchParams.set('view', pieces[3] === 'map' ? 'map' : pieces[3] === 'plan' ? 'week' : 'day');
    if (pieces[2] === 'landing-practice') target.searchParams.set('training', 'true');
    if (/^landing-(?:italy|cruise|japan)$/.test(pieces[2])) target.searchParams.set('trip', pieces[2].slice('landing-'.length));
    if (pieces[3] === 'days' && pieces[4]) target.searchParams.set('day', pieces[4]);
    return NextResponse.rewrite(target);
  }
  // The phone preview (app/dev/phone) runs on fixtures with no account, so it
  // skips sign-in — in `next dev` only. In production /dev/ goes through the
  // normal check and the page itself is a 404 (devOnly.test.ts).
  if (devPreviewAllowed() && request.nextUrl.pathname.startsWith(DEV_PREVIEW_PREFIX)) {
    return NextResponse.next({ request })
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    // manifest.json and sw.js are public static files. Running them through
    // session handling redirects them for an unauthenticated fetch, and Chrome
    // can't install or update a PWA whose manifest 307s — which is what kept
    // the share target from appearing. The google….html file is how Google checks who owns the site; it must stay.
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|google76adfb545b912c79.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

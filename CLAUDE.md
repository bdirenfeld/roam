# Roam — Project Brief for Claude Code

## What this app is
Roam is a luxury travel planning app for high-net-worth individuals — investment bankers, executives, and cultural tastemakers. It is the tool a boutique travel concierge firm would use to plan bespoke trips for their clients.

## Design philosophy
The aesthetic reference is **Monocle magazine meets Condé Nast Traveller**. Every design decision must feel editorial, restrained, and premium. Never SaaS, never consumer-grade.

The benchmark: someone opens Roam in a Centurion Lounge and the person next to them asks "what app is that?"

## Visual system
- Background: `#FAF7F2` (warm parchment)
- Primary / buttons / active states: `#1A1A2E` (deep ink)
- Single accent, used sparingly: `#C4622D` (burnt sienna)
- Card surfaces: `#FFFFFF` white
- Secondary text / icons: `#6B7280` warm slate
- One typeface: DM Sans (`font-display` = DM Sans 500, -0.01em). Since 24 Sep 2026.
- Playfair Display is not loaded any more. Before that date every `font-display` was italic
  because the app only loaded Playfair's italic faces — an accident, not a choice. The journey
  name on the cover was already DM Sans. `globals.css` neutralises the `italic` utility on
  `.font-display`; do not add `italic` to display text and do not bring Playfair back.
- Icons: Phosphor Icons at `weight="light"` — never Heroicons or Lucide

## Language and tone
- "Journey" not "trip"
- "Plan a journey" not "new trip"
- "Archive this journey" not "delete"
- "In preparation" not "planning"
- "Add to this day" not "add card"
- Editorial, cultured, and specific — never CRM-like or SaaS-like
- Copy should read like a well-edited travel magazine, not a productivity tool

## What to never do
- Never use Inter or a system font for display text; DM Sans is the one face
- Never use aggressive red for soft or reversible actions
- Never use "Danger zone" section labels — use "Manage journey" instead
- Never introduce multiple competing accent colors
- Never use checkbox-heavy filter panels — use opacity and toggles
- Never reintroduce a serif display face without Brennan asking for it by name
- Never push to a feature branch — always push directly to main
- Never batch more than 2-3 related changes in a single prompt

## Tech stack
- Next.js 14, Supabase (Postgres + auth), Mapbox GL JS, Tailwind CSS
- Google OAuth for authentication
- Google Places API for card photos and place data
- Deployed on Vercel, pushes go directly to main
- **Server-side "who is signed in" = `getAuthUser(supabase)` (lib/supabase/authUser.ts), never `auth.getUser()`.**
  getUser is a round trip to Supabase Auth; on 27 Sep 2026 Auth slowed to 4–13 s and middleware read the
  timeout as "signed out", bouncing day taps to /login (phone showed "Application error"). getClaims checks
  the token locally; day pages went from 4–9 s to ~0.3–0.5 s. getUser stays only where user_metadata or a
  verified email is needed (profile, send-invite, checkout).
  The same goes for the browser and the API routes (every photo request used to ask). The masthead
  reads the avatar from `getSession()`. `authUser.test.ts` fails if anything else calls getUser.

## Database schema — the live DB is the source of truth
- `supabase/migrations/001_schema.sql` is **stale**. Later schema changes (column drops, nullability) were applied directly to the live database and are **not** captured in `supabase/migrations/`.
- Before writing any insert/select, verify columns against `src/types/database.ts` **and** an existing working query for that table (e.g. `AddToTripSheet`'s `cards` insert) — never against `001_schema.sql`.
- Known divergences from `001_schema.sql`: `cards` no longer has `title`/`type`/`sub_type`/`lat`/`lng`/`address`/`cover_image_url` — world facts live on `places`, joined via `cards.place_id`. `cards.day_id` is nullable.

## Git rules (critical)
- Always start by running `git branch` and confirming you are on main
- Always run `npm run build` before pushing
- Always push directly to main — never create feature branches
- Always end by running `git log origin/main -1` and `git log origin/HEAD -1` — both must show the same commit

## Supplemental data pattern (weather, etc.)
- Fetched once per trip using a **module-level `Map` keyed by `tripId`** in the client component — survives `router.push()` navigations without a Context provider or Zustand
- Fails silently: `console.error` once, no retry, no error UI — the feature degrades gracefully
- Loading state: reserve layout space (empty placeholder div at fixed height) so data arrival causes zero layout shift
- Weather provider: **Open-Meteo** — no API key, 16-day forecast horizon, always include `timezone=auto`
- Endpoint: `https://api.open-meteo.com/v1/forecast` with `daily` + `hourly` params; parse into a `Record<string, DayWeather>` keyed by `"YYYY-MM-DD"`

## Gap cards (timeline connectors)
- Gap cards are tappable timeline connectors, not content. Visual style: dotted vertical spine + italic duration label + quiet add affordance. Pressed state wakes up Sienna (`#C4622D`).
- The dotted line aligns with the activity icon column: 33px from the card's left edge (3px border + 12px `p-3` + 18px half of `w-9`). Use a `w-[33px] flex justify-end` column so the 1px line sits flush-right at the icon axis.
- Line height scales with duration: 36px for gaps < 2 hours, 56px for 2+ hours.
- Pressed state managed with `useState` + `onPointerDown/Up/Leave/Cancel` — not CSS `active:` — because background-image can't be toggled via Tailwind pseudo-variants cleanly.
- Gap handler signature: `onGapTap(startTime: string, endTime: string)` — both times carried even if downstream only uses start for now.

## Color token conventions
- Neutral muted text: **`text-activity/50`** (warm Ink at 50% opacity, `rgba(26,26,46,0.5)`) — warmer than `text-gray-500` on parchment. A named semantic alias (`text-ink-muted`) is a future cleanup.
- Condition/weather icons: inline hex is intentional — these are semantic accents (`#D18A2E` amber, `#3A7CA5` rain blue, `#8B8680` grey) not neutral tokens
- Icons within SVG-heavy UI (weather): use inline Lucide SVG paths at 13×13, `strokeWidth=2`, rather than icon components, to avoid wrapper divs in tight layouts

## Verification limits — READ BEFORE CHANGING MOBILE LAYOUT
- **Claude cannot see Roam at phone width.** Localhost bounces to login (the Supabase session cookie is scoped to the vercel.app domain) and Chrome's `resize_window` does not narrow the viewport — `innerWidth` stays 1920.
- Therefore: **a mobile-only layout change is proposed, never pushed.** Reasoning about `sticky`, `overflow`, and scroll containers from source is not verification. On 2026-08-29 three consecutive "fixes" for a scrolling issue were shipped blind; two rendered duplicated/ghosted entries on Brennan's phone and were reverted (`64e69a2`, `bea4276`).
- `.mobile-container` sets `overflow-x: hidden`, which per spec computes the other axis to `auto` and makes it a **scroll container** — so `position: sticky` inside resolves against that box, not the viewport. Swapping to `overflow-x: clip` is the textbook fix and it still broke the render. **Leave it alone.**
- Known, accepted, cosmetic: the day header scrolls away at the bottom of a long day.
- **A containment rule that exists only at `md:` is a mobile bug waiting to happen.** The day map box carried `md:overflow-hidden`, so it clipped on desktop and not on a phone. Mapbox forces every marker to `position: absolute; top: 0; left: 0` plus a translate; markers outside the visible extent got large offsets, escaped the 192px box, landed far down the page and inflated the document scroll height — a huge dead gap below the card list with duplicated card rows stranded in it. Fixed in `bc5f376` by clipping at every width. When a mobile-only visual bug appears, grep the component for `md:overflow`, `md:h-`, and `md:rounded` before theorising about anything else.

## Card faces (agenda rows) — what a row is allowed to say
- A row shows **facts, not prose**: category label + short address ("Restaurant · 235 Mulberry St, New York"); flights show `ORIGIN → DEST · time`. Notes are never surfaced on a card face — they read inconsistently and truncate mid-word. The writing lives inside the card.
- **Row E (24 Sep 2026):** the left rail is the time in its pill and nothing else. The pin
  number is not drawn on the row (the map pins keep it; a pin tap lifts the row). The category
  glyph leads the subtitle in place of the category word ("🍴 Via Rosina"). Read left to right:
  time · title · picture. Brennan's test: squint and every row must keep the same silhouette.
- **Two lines, no exceptions (24 Sep 2026):** title on line one, ONE meta line on line two,
  truncated, nothing below. Hours warning replaces the address; rating and price follow;
  then the badges (Booked, checklist, attachments) inline. Recommended-by is not on the face.
  A note shows its lead line, cut at the edge. Every row is the same height; that is the
  point ("visually it just looks off" when a row runs to three).
- The day map box is `h-48 min-h-[12rem] flex-shrink-0` and the list scroller is
  `overscroll-y-contain`: on Android the address bar changes the viewport height
  mid-scroll and the map must not squish with it.
- Every row carries a 52px tile. A place shows its photo; a place with none, and a note, show
  a quiet tile (edit_note glyph on #F3EFE4). The old "no placeholder, the asymmetry is honest"
  rule is gone: he asked for a default picture so notes don't "look weird".
- `places.cover_image_url` is null for every row; photos are fetched client-side. Do not treat a null there as a missing image.

## Estimate (trip budget)
- Table `trip_budgets` (trip_id PK, user_id, currency, fx_to_cad, `assumptions` jsonb, `basis` jsonb), own-rows RLS.
- Lines in two groups (`standard` / `additional`). **13 Oct 2026 (Brennan):** Car hire is Standard with its tick; Restaurants + Groceries carry `parent: "food"` and render folded under one Food row; Gifts and Tourist tax are gone; Additional = Dog boarding + `assumptions.customLines` (name + one figure, shared). `migrateAssumptions()` (run in load.ts) turns an old saved Gifts-on into a custom "Gifts" line so totals did not move (Japan $650, Costa Rica $400, Rome $120). Model in `src/lib/budget/model.ts`; `src/lib/budget/load.ts` is shared by the route and the overlay so the two can never drift.
- Defaults ship with **prices blank and counts real** — the app never invents a price. `suggest()` fills them from a great-circle flight band and per-card `details.budget`.
- **Sub-components must live at module scope.** Defining `Row`/`Shell` inside the component body gives them a new identity every render, which remounts the subtree and destroys the focused `<input>` — that was the "typing one digit kicks me out of the cell" bug.

## Share target: straight to the map (26 Sep 2026)
- `public/manifest.json` declares a `share_target` at `/share`, so Roam appears in the **Android** share sheet (TikTok → Share → More → Roam; Instagram → paper plane → Share to → Roam). iPhones cannot share into a web app.
- Two things break this silently and both have bitten: `public/sw.js` caching `/manifest.json` as an immutable asset (**bump `VERSION` on every sw.js change**), and `src/middleware.ts` intercepting `manifest.json`/`sw.js` (the matcher must exclude both).
- **Ideas is retired.** Brennan: "cut out all the middle steps". `/share` shows the shared video first (poster from TikTok oEmbed via `/api/share/preview`, tap to play the embed; Instagram gets the player only), then "Which place is this?", the caption guess, and the map's search. No autofocus; the video shrinks to a small tile while typing. His correction the same day: a bare search box made you forget what you were saving. Pick a place → `nearbyJourney` (`lib/share/journeys.ts`: within 150 km of the destination point OR any pin; archived journeys count, live ones win) → `pinPlaceToJourney` → `/trips/{id}/map?pin={cardId}`, which flies to the pin and opens its card (Put on a day lives there) + a toast with Undo. No journey near → one list: journeys, Wishlist (household owner only — it lives inside Your year), "A different place". Undo deletes the card and returns to `/share?choose={googlePlaceId}`, i.e. that list. Wishlist saves land on `/trips?year=1`, which opens Your year.
- Nothing is written until a place is picked (the old screen saved an `ideas` row on arrival). Accepted: an interrupted share is lost.
- TikTok only: `/api/share/suggest` follows the short link to the full URL (oEmbed answers far more often for it), reads the caption, asks Claude Haiku for the one place (`lib/share/caption.ts` parses), finds it with Google Find Place, and the screen shows it as the first row. Never saves on a guess. Instagram gives no caption. Quota `shareSuggest` 60/day.
- The `ideas` table stays for the record; `/ideas` redirects to `/trips`. Its screens, `PromoteToWishlistSheet`, `IdeaEmbed`, `SetLocationSheet` and `/api/embed` were deleted with it.
- Prototype agreed before the build: https://claude.ai/artifact/LbU5wJTRTRyppJimMNbtXh

## Mobile reachability trap
- `DesktopMasthead` is `hidden md:flex`. Anything whose only entry point is added there is **invisible on a phone**. This has shipped twice (the estimate entry point, then ideas). Every new destination needs a mobile door.

## Overlay-hosted screens (Overlay.tsx)
- A screen mounted inside `Overlay` must make its root a **flex item of the card** — `flex-1 min-h-0 flex flex-col` — never `h-full`. The desktop card is `h-auto max-h-[86vh]`, so a percentage height resolves to auto, the card clips at 86vh and the `flex-1 min-h-0 overflow-y-auto` body inside never gets a bound. That was the "Estimate won't scroll on desktop" bug (fixed in `a967532`). Mobile hid it because the sheet is a fixed `h-[92dvh]`.

## Map pin popup (MapPinPopup.tsx)
- **The pin card, shortened (24 Sep 2026):** no type chip; the stars row carries the category
  (tap the word to change the type) on the left and three 28px glyph discs on the right —
  directions, website, call — the card sheet's disc style. The old worded pills are gone. The
  source link is NOT a fourth disc (four wrapped the 300px card): it rides on the fold line.
  Note and recommender fold to one line + "more · from TikTok · ★ recommended by"; open, both
  are tap-to-edit as before, then "less". Mock: https://claude.ai/artifact/QJDdayfWXwDyEoDyjvPSTc
- **Half the size (24 Sep 2026, later):** no hero. A 64px photo tile beside the name opens the
  swipeable gallery above the card (`photosOpen`); ✕ folds it. Heart at the end of the name.
  "Put on a day" is a quiet 36px chip on the action row with the three 36px discs to its
  right. The empty state is one line ("Add a note"); "more" only when there is something to
  unfold. ~150px closed. **Remove (26 Sep 2026; superseded 6 Oct — now a "Remove from map" link at the bottom, see batch B below):** a 24px bin beside the ✕, always visible when
  `onCardDelete` is passed; the old "remove from map" link in the open note state is gone (he could not
  find it). Not on the action row: a restaurant already fills that 280px row with four discs.
- **Condensed on the phone, hero on desktop (24 Sep 2026, latest):** `desktop` is a
  matchMedia(min-width 768) state. Desktop always shows the swipeable photo at the top and
  no tile ("leave the big picture at the top to scroll through"); ✕ closes. Phone: 44px tile
  (no badge) matching the two text lines, `p-2.5`, action row `mt-2`, and no "Add a note"
  line on the face — a pencil disc leads the action-row discs when there is no note and
  opens the note straight into the editor (`DetailsField startEditing`). A saved note still
  shows as one line. Mock: https://claude.ai/artifact/HSbDNXLPEPcKx4RiRYV3MY
- `details.notes` and `details.recommended_by` are edited in place on the popup via `DetailsField` (tap the line; dotted link when empty). Each save merges one key and calls `onCardUpdate` so the pin restyles. The type editor behind the pencil still carries its own recommended-by input.
- A scheduled copy of a place is a separate card: `recommended_by` set on the interested card does **not** carry to the in_itinerary card, and the map shows the scheduled (filled) pin first. `scheduleCardOnDay` should copy it; until it does, set both.

## Budget (Estimate) screen
- Contingency and Paid with points are the last two rows INSIDE the Additional group
  (Brennan, 25 Sep 2026). Folded, the Additional bar carries `extraAmount` = contingency −
  points and `extraItems`, so Standard + Additional = Total on the folded screen. Tests open
  the group first (`openAdditional()`).
- The split rows are a third group, **Sharing** (25 Sep 2026): folded, `caption` = "3 of 8 are
  theirs" / "just you" and `amountText` = their share. Rows inside are "Other travellers" and
  "Their share" — the old labels were cut off at 360px. Keep row labels under ~16 characters.

## Card sheet and save sheet — click-audit conventions (Sep 2026)
- `AddToTripSheet` pre-picks type/sub_type from `place.details.types` via `lib/places/inferType` (the bulk importer's table). A miss leaves the pills unselected; never make the pill mandatory again — it was the most-taxed tap in the app.
- `CardBottomSheet` delete has **no confirm**: every host (PlanBoard, DayViewClient, FullMapClient) offers a 6-second undo through `onCardDelete`. A new host that mounts the sheet must provide undo or it gets an unrecoverable delete.
- The empty "Add a checklist" row IS gated behind "Add details" (24 Sep 2026): a card with no
  checklist shows nothing at the top; open Add details to start one. A checklist with items
  always shows first, as before. A hotel card never offers one (21 Dec 2026).
- Notes and recommended-by are never gated behind "Add details" for the owner. The standalone notes row in the sheet hides itself when `showEmptyFields` is on so the detail component's own row doesn't duplicate it.
- The full tap-count audit and remaining batches live in memory (`roam-click-audit`).

## Unscheduling (lib/scheduleCard.ts → unscheduleCard)
- Scheduling COPIES, so "take off this day" = delete the scheduled row, after making sure an `interested` copy of the place exists on the journey (one is written if not). Callers then fire `onCardDelete(card.id)` so the host's existing 6-second undo applies. The map popup also fires `onCardCreated` for the copy it may have written, so the hollow pin appears without a reload.
- The shared `AppMenu` carried Ideas until 26 Sep 2026 (retired); on the phone only, Profile. Desktop keeps Profile/Sign out in the masthead avatar dropdown.

## Bottom sheets: the whole sheet swipes (hooks/useSheetDrag.ts)
- Bind `useSheetDrag` handlers on the sheet ROOT, never only the handle — Brennan has asked for this twice. Pass `{ mobileOnly: true }` for sheets that become centred modals at md+. The hook finds the nearest scrollable ancestor of the touch target, so a list inside the sheet still scrolls and a swipe only dismisses when that list is at the top; wire `onTouchCancel` too.
- Do not write another local `useSheetDrag`; GlobalSearch, JourneyNotes and YearView now delegate to the shared one. Seven older sheets (AddToTripSheet, BoardBgPicker, ConfirmationPreviewSheet, CreateCardSheet, DocumentsSheet, LinkPlaceSheet, NoteCardSheet) bind on their root with hand-rolled handlers and no scroll guard — migrate them when touched.

## Feedback: one toast, undo on every delete, Escape on every overlay (ui/Toast.tsx, hooks/useEscapeKey.ts)
- `useToast()` is the only way to tell the user something failed or was undone. No new
  toast pills, no per-host undo bars. `toast({ message })` for a notice (3 s);
  `toast({ message, undo })` for a delete (6 s, re-insert under the ORIGINAL id so
  attachments and links keep pointing at it). The Plan board still carries its own
  bar (card + list undo) — fold it in when you next touch it, don't add a third.
- Every Supabase write in a user action reads its `error`. On refusal: restore the local
  state, then `toast({ message: "Couldn't … Try again." })`. A `console.error` alone is
  a silent failure and the UX audit (Sep 2026) counted 32 of them; don't add a 33rd.
- Journey hard-delete goes through `lib/deleteJourney.ts`, which also detects the RLS
  "no error, zero rows" refusal a guest hits.
- Any overlay, sheet or confirm that is not on `Overlay.tsx` calls `useEscapeKey(onClose,
  active)`. Hooks stay unconditional: pass `active` for a confirm that is only sometimes open.

## The journey menu (ui/AppMenu.tsx) stays at six plain rows
Journey notes · Share journey · Estimate · Bookings (host-provided `extra`) · Journey settings ·
Ideas. No subtitles. Nothing app-level (Search, Plan a journey, Profile) goes in it: Search is a
glyph in the phone header and a button in the masthead, Plan a journey is the "+" on Journeys,
Profile is the avatar. Brennan's phone verdict, Sep 2026: "way too much in a menu". Before adding a
row, ask whether it is about *this journey*; if not, it belongs on the Journeys page or the header.
Same rule for sheets: two sheets doing one job in two styles get merged (the Add-to-this-day sheet
lists saved places first, Google after, in the house parchment).

## Colour ground: white is what you touch, warm near-white (#F5F4F1) is only the desktop table
Every sheet, overlay, popover, menu and phone page is white (`#FFFFFF`). Parchment (`#FAF7F2`)
is the ground BEHIND cards on desktop pages (Journeys grid, Plan board, Map sidebar) and nothing
else. Phone pages that share a component with desktop use `bg-white md:bg-parchment`. Brennan,
from his phone, Sep 2026: "a mix of parchment and white… should we just go to white?" Don't
reintroduce a cream sheet to "match" another; match white.

## `.mobile-container` uses `overflow-x: clip`, never `hidden`
`hidden` turns the phone column into a scroll container and silently kills every `position: sticky`
inside it (the Ideas filter row sat still for a day). `clip` trims the same overflow. If a sticky
element stops sticking on the phone, look for a new `overflow: hidden` ancestor before anything else.

## Excursions in the Estimate
Every activity card panel has a "Cost per person" row writing `details.cost_per_person` (a number,
in the currency you were quoted in). `lib/budget/load.ts` reads `details.budget` first, else
`cost_per_person` (converted like any non-CAD budget), else counts the card as uncosted; the
Excursions line's hint reads "from N cards · M uncosted". The planning skill writes `budget`;
the card sheet writes `cost_per_person`; both feed the same line.

## Text tones (contrast, Sep 2026)
Ink `#1A1A2E` over white: 0.62 alpha = 4.8:1 (AA for small text) — this is CAPTION; 0.5 = 3.3:1
— this is SOFT, for hints and placeholders only, never for something a person must read; 0.55
(3.85:1) and 0.42/0.35 were the old tiers and fail. The accent is `#B0541F` (5.1:1 on white,
4.75 on parchment); `#C4622D` was 4.09 and is gone. Don't reintroduce either.

## Offline writes: three helpers, not raw Supabase (lib/offline/queuedWrite.ts)
`queuedUpdate`, `queuedInsert`, `queuedDelete` return `{ queued, error }`. Offline or on a hung
request they enqueue and return `queued: true` — keep the optimistic UI, never roll back. A
`queuedDelete` of a row whose insert is still queued cancels the insert and sends nothing. The
caller gives inserts their id (`crypto.randomUUID()`), so the local row and the server row agree.
Routed through these: card delete (sheet, pin popup, map sidebar, board, unschedule), card
restore/undo, note cards, template cards, list create/rename/delete, schedule-to-day.
NOT queued, on purpose: anything that needs the network to be meaningful — saving a Google
place (needs the places upsert), bookings import (parse API), sharing (email), the estimate.
The indicator shows "You're offline…" whenever the browser is, and "N changes will sync" once
something is queued. Queued inserts are not overlaid on cached reads: after a reload while still
offline, a card created offline is absent until it syncs. Known and accepted.

## Exchange rate: two live sources, then a dated table — never "a guess" (lib/budget/currency.ts)
**Home currency (6 Oct 2026):** a person's money is in `homeCurrencyFor(users.home_country, passport_country)`, else CAD —
the Estimate (loadEstimate reads the viewer's row; `fx_to_cad` is really "to home"), Bookings' "What did it cost?" default,
and stay prices (SerpApi `currency`). Rates and the reference table convert to that home. Local prices keep the destination's currency.
**7 Oct 2026:** the Budget's suggested prices are CAD priors scaled by `cadToHome` (live, else the table) and written with
`homeSymbol`; distances start at `homeOriginFor(home_airport, home_city, home_country, passport)` (lib/budget/homeOrigin; YYZ/Canada = the old
Toronto point, blank = Toronto). A typed rate saves `assumptions.fxBase` (the typist's home); a row without one is CAD-based and is
carried into the viewer's home on load (`typedRateToHome`). WhereToStaySheet writes each price with its row's `currency`; the search's "Over your Estimate" flag and the accommodation basis line take `homeSymbol` too.
`fetchRateToHome` tries exchangerate-api's open feed, then Frankfurter on `api.frankfurter.dev`
(the old `api.frankfurter.app` host only redirects now, which is what broke the live rate on
2026-09-04). If both fail the Estimate uses `REFERENCE_RATES` and says "the <month> rate";
refresh that table and `REFERENCE_MONTH` now and then (`open.er-api.com/v6/latest/CAD` gives
every rate at once). The row's caption names its source: typed, today's, reference, or last saved.

## Estimate reads costs off attachments ("ticket" rows)
A scheduled activity card with no cost but a parsed attachment takes its cost from
`card_attachments.parsed_data` (`ticketCost` in lib/budget/load.ts): `cost_per_person` first, then
anything shaped like a whole bill (`cost_total`, `total_cost`, `amount_paid`…), then a per-adult
price. The parser names fields loosely, so match on shape, never a fixed key list. The row is
tagged "ticket"; typing over it writes the card and wins. Nothing is written to the card by the read.

## Ideas: links play in place (RETIRED 26 Sep 2026 with Ideas; kept for history)
`/api/embed?url=` resolves short links (vt./vm.tiktok.com, youtu.be) and returns a player URL for
TikTok (`/embed/v2/<id>`), YouTube (`/embed/<id>`, Shorts portrait) and Instagram (`/<kind>/<code>/embed/`,
best effort — private posts stay blank). The row loads it only when opened. The row shows a 200px poster with a play button first (TikTok oEmbed / YouTube hqdefault; Instagram has none, so a plain tile); the tap that swaps in the player also asks for autoplay. Never auto-play in a list. There is no CSP in
next.config, so frames need no allow-list; if one is ever added, allow those three hosts in
`frame-src`.

## Estimate looks prices up for the blanks (api/estimate/find-prices)
"Estimate from this journey" also POSTs the journey to `/api/estimate/find-prices`: every
scheduled activity with no typed cost, no budget and no readable ticket goes to Claude Sonnet
with server-side web search (`web_search_20250305`), four at a time, and comes back per person
in the journey currency. The route writes `cost_per_person`, `budget` and
`cost_source{kind: found|guess, url, note}` to the card so nothing is looked up twice. Table tag
order: booked › ticket › found (links to the page) › guess › est. There is no separate button
— Brennan: "why can't this be part of the Estimate button itself?" — and it never runs unasked.

## Estimate defaults learned from the seven-journey audit (Sep 2026)
Unknown country → home currency (CAD), never euros. Within ~80 km of home → no fare, car hire
and dog boarding off (`defaultAssumptions(..., home)` and `suggest`). Countries where tourism
is priced in US dollars (Costa Rica, Panama, Ecuador, Belize, Cambodia…) map to USD in
`currency.ts`, not their local unit. The Excursions hint is "N of M without a cost" and may wrap.
Counts, rows and the table follow the `items` state, so a lookup updates them without a reload.
The price lookup writes each card as its answer lands, runs eight at once, starts no new batch
after 35 s and returns `remaining`; the client toasts "N still to look up — tap Estimate again".
The prompt carries the journey's other stops in day order so a park or venue fee is paid once.
Car hire starts off in metro cities (`isMetroCity`); meals out seed at every other night.

## Entry requirements (lib/entry, api/entry/check, trip/EntrySection.tsx, day/EntryLine.tsx)
One `trip_entry` row per journey (migration 009): `passports text[]` at journey level, `data` jsonb
(shape in lib/entry/types.ts), `changed`, `checked_at`. The lookup reads the Government of Canada
travel advice page with Claude + web search and returns lines (visa / before / onward / passport /
other-N); a "done" tick survives a recheck by key. EntrySection and EntryLine read their own row —
no page or overlay plumbing. EntryLine runs the first check in the background for the owner of a
future journey, rechecks inside 30 days if the answer is more than 7 days old, never checks a
past journey, and does nothing (spends nothing) when the select errors. `TripSettingsLink
section="entry"` scrolls to the block. It never applies for anything.
Settings order: cover → Name/Destination/Dates/Travellers → Travellers list → Entry (one row,
closed; `defaultOpen` from the Agenda line) → Share as flat rows (no card) → Archive/Delete.
Every section speaks the row language: `px-5 py-[14px] border-b border-black/5`, a `w-20`
uppercase label, the value, a quiet action on the right. The consent-letter line is standing on
any journey with a child (route adds it; the lookup's own wording is filtered out).
Advisory level rides the same lookup (`data.advisory` {level 1–4, label, reason}): silent at 1,
one fact line at 2+, leads the Agenda line at 3–4, a level change toasts like a rule change.
Never the full risk page.
The desktop masthead's menu lives in the layout, so any host-owned row (Bookings) is a
`window` event (`roam:open-bookings`) that Day, Plan and Map listen for — the six rows are
identical on both widths.

## One look (consistency sweep, Sep 2026)
`ui/JourneyHeader.tsx` is the phone header for Plan and Map (the Agenda keeps its own copy because
its subtitle is the weather): back, italic title + small line, search, menu, 44px glyphs, white
bar. `ui/AddPlaceRow.tsx` is the one "Add a place" (ringed plus, quiet row; `centered` for an
empty state). Primary buttons are `rounded-full` ink pills, one per screen. Bookings lives in the
menu only — no separate chip on any width.
**The phone ··· menu's own z-index is inert.** It always sits inside a host that is its own
stacking context: JourneyHeader (z-30 in flow on Plan; pinned at 65 over the Map for guests) or,
for an owner on the Map, FullMapClient's `MAP_DISC` (65). The Map ladder is sheet 60 → host 65 → full-screen card 70. If the menu
hides behind something, raise the HOST, never the menu. The menu was raised to 80 twice (11 and
24 Sept) and fixed nothing either time; `lib/ui/layers.test.ts` now fails on it for both hosts.
Ground tokens (Sep 5 2026, Brennan chose "warm near-white" over the cream): `--background`
#F5F4F1; secondary tint #F0EFEB (was #F7F3EA); the "Add from saved" pill #EDECE8 (was #F2EDE3).
The cream #FAF7F2 is gone everywhere, including as off-white text on ink buttons.
The body ground is Tailwind's `bg-parchment` token (tailwind.config.ts), not only `--background`;
both now read #F5F4F1. Change the ground in both places or the body keeps the old colour.

## Guests (Sep 2026 walk-through)
The invite page (`journey/[token]`) names the journey, dates, host and cover before sign-in — the
token is the invitation, so its holder may see the title. Guests get Bookings read-only (menu row
on both Agenda and Map; `onImport` undefined hides Upload and the empty state says nothing has been
added). The entry line is plain text for guests; settings, estimate and the Plan tab stay owner-only.
Menu rows read Notes · Bookings · Ideas · Estimate · Share · Settings — never "Journey notes" or
"Journey settings": you are already inside the journey when the menu opens (Brennan, Sep 2026).
Bookings (plan/DocumentsSheet.tsx) lists two stores: `documents` (uploaded through the sheet) and
`card_attachments` (added on a card). New York had eight card attachments and an empty sheet before
this. Card files open in a new tab and delete from their card, not here.
`card-attachments` is a PRIVATE bucket: `file_url` (a /object/public/ URL) never resolves. Open a
file through `createSignedUrl(s)` on `file_path`, signed before the tap (iOS blocks a post-await
window.open). Every bottom sheet uses `useSheetDrag` — hand-rolled touch handlers dismiss on scroll.
Never nest interactive elements: CardSurface is a `<button>`, so anything tappable inside it is a
`<span role="button" tabIndex={0}>` with a keyboard handler. A `<button>` inside it made the HTML
parser close the card early — the rest of the day spilled out below the nav and hydration bailed.
Add sheet: the name opens the card (`onPreviewCard`), the pill adds, the row turns "Added ✓" and the
sheet stays open; the host lifts the last added card on close. Files open in `ui/FileViewer.tsx`
(× at top, "Open in browser" fallback) — never a bare `target="_blank"` from a sheet on the phone.
Add flow: "Added ✓" is the undo (queuedDelete + `onCardRemoved`); a previewed card returns to the
add sheet on close (`returnToAddRef`); untimed cards reorder by press-and-hold anywhere on the row
(listeners on the row, `touch-action: manipulation`, no grip); the untimed group is introduced by one
italic line, not a small-caps rule.
Agenda cards are `select-none` (a long press on a phone otherwise means "select text"), and an
untimed card drags only from its visible ≡ handle (`touch-none`); a whole-row drag cannot claim
the touch without killing scroll. Timed cards never drag. Press-and-hold cannot be tested by
script — say so and let Brennan's thumb decide.

## The time chip and the quick time sheet (Sep 2026)

- Every agenda card's time is a tappable chip in the rail (`CardSurface` `onTimeTap`,
  a `span role="button"` because the card itself is a `<button>`). Untimed cards
  read "No time". The rail is 62px on phones so "12:30 PM" fits; `GapRow`'s
  spacer must match.
- `TimeSheet.tsx` is the sheet: Start/End are TYPED text fields read by
  `parseTypedTime` ("230p", "14:30", "9", "noon"; a bare 1–6 is afternoon,
  7–11 morning), with the reading shown under the field and a sienna ring
  when it is not a time. A ±15-min length stepper, Morning/Lunch/Afternoon/
  Evening, No time, Done. An end at or before the start is dropped, not saved.
  An untimed card opens with `suggestedStart` = the end of the day's last
  timed card (DayViewClient), so the common case is chip → Done.
- `DayViewClient.handleTimeSave` writes `start_time`/`end_time` via
  `queuedUpdate`, re-sorts with `agendaOrder`, lifts the card, and the toast
  carries Undo. Drag-reorder stays for untimed cards only: ordering timed
  cards is done by changing the time, never by dragging (the old time would
  ride along and put the card back).
- The Agenda entry line's × stores the exact headline in
  `trip_entry.hidden_headline` for the owner (RLS: owner updates, members
  read), so it holds on every device and for guests. A guest's × falls back
  to `localStorage["roam:entry-line-hidden:<tripId>"]`. New words (a rules
  change, a tick) bring the line back either way.
- Phone headers carry no subtitle on Map or Plan ("Map · 90 places", "Plan"
  said nothing); the Agenda keeps its weather line.

## A Supabase query builder does nothing until something awaits it

`void supabase.from("t").update(...).eq(...)` sends NO request — the builder
is lazy and only runs on `await` / `.then`. Three "changed = false" writes
and the entry-line × were silently dead this way (found Sep 5 2026). Fire
and forget must be `.then(({ error }) => …)`, never `void`.

## Sept 5 2026 afternoon: the rules these changes set

- **No drag on the Agenda.** Order is the clock; an untimed card gets its place
  by being given a time (the chip). Do not bring dnd-kit back to CardTimeline.
- **One time control.** The agenda chip and the card sheet both open
  `day/TimeSheet.tsx`. Never add a second time editor.
- **One label table.** `lib/subTypeLabel.ts` names every place kind; a new
  `sub_type` goes there or it renders humanised from the key.
  A new kind also goes in all FOUR pickers (CardBottomSheet, CreateCardSheet,
  AddToTripSheet, MapPinPopup; each wrapped in sortOptionLists, so A-Z is
  automatic), the map Filter (MapSidebar), Find (find/gaps KINDS + ask.ts words;
  gaps.test fails if Find and the Filter differ), a glyph in mapPins
  MATERIAL_ICONS (+ PIN_ALIAS or an SVG), and inferType if Google has a type for it (18 Nov 2026).
- Screens hosted in `Overlay` take `variant="overlay"` +
  `onDismiss` and render × instead of ‹.
- **Install banner** is `ui/InstallBanner.tsx`, mounted once in (app)/layout.
  Android gets the browser's own prompt behind a button; iPhone gets the
  two-step text; a website cannot install itself, so do not promise that.
- **Plan a journey** takes invite emails and posts each to
  `/api/share/send-invite` right after the trip and days are inserted.
- Map filters read **Saved · Scheduled**.

## Day map stacking and the passport picker (Sept 5 2026, evening)

- `DayMap` never nudges a pin. Pins within `STACK_PX` (30) on screen collapse
  into the lowest-numbered one, whose badge lists every number ("2 · 3",
  "2 – 4"); `restack()` runs on `moveend`. Tapping a stacked pin fills the
  screen on a phone (`expanded` / `onToggleExpand` from DayViewClient) and
  fits the group at maxZoom 17. The badge is 18px / 11px bold ink.
- Held: edge chips (open on where the day mostly happens) and count clusters
  on the big map — both mocked up, his call after real use.
- Passports in Entry are chosen from `lib/countries.ts` (name + demonym);
  the demonym is what is stored and what the check reads. Free text is never
  saved.
- Full-screen day map: `DayMap` takes `dock` (the day's `CardTimeline`) and
  `focus` ({cardId, nonce}); DayViewClient swaps `onPinTap` for a scroll-and-
  lift handler while expanded, and a card tap flies the map (same card twice
  opens it). Stacking measures the drawn pin (`PIN_FALLBACK_PX` only before
  first layout).
- `lib/countries.ts` carries aliases (UK, USA, Holland…) and every ISO
  territory; `isKnownPassport` decides the sienna "not on our list" chip.
  Free text IS kept now, but always marked.
- The hotel is a `PinItem` with `index: -1` and no z-index lift, so it stacks
  like any pin ("2 – 4 · ★"). The full-screen map is `z-[55]` (above the
  BottomNav's z-50, below the z-60 sheets). A card tap in the dock never
  changes zoom: on-screen pin jumps, off-screen pin slides in at current zoom.

## The big Map has NO rings (Sept 5 2026, reverted)

Count rings on the Map tab shipped as 961000c and Brennan reverted them the
same evening: "It's terrible. Please revert back. I like the way it was
before." The Map draws every pin at full size, as it always did. Do not
bring clustering back to FullMapClient without him asking for it by name.

## Spending routes: sign-in and quotas (scale audit, Sept 2026)

Every API route that calls Claude, Google, Mapbox or Unsplash goes through
`lib/api/guard.ts`: `requireUser()` (401) then `underQuota(supabase, key,
QUOTA.key)` (429). Counts live in `public.api_usage` per user/route/UTC day
behind the SECURITY DEFINER `bump_api_usage` (authenticated only). A new
spending route MUST use both; a new limit goes in `QUOTA`. The counter fails
open on a DB error and logs. Five routes had no sign-in check before this.
- **The admin (24 Dec 2026, migration 041):** `/admin` is Dashboard, People, Trips, Money (`components/admin/AdminApp`), replacing the journeys table. One call, `admin_snapshot()` (service role only), sends everything; `lib/admin/model.ts` works out who is stuck, the numbers and the message, in the browser. Every `/api/admin/*` route starts with `requireAdmin()`. `app_opens` counts days people open Roam (`OpenMark` calls `mark_open()`). See it with 1,000 made-up people at `/dev/admin` in `next dev`. The dashboard's layout is settled: don't rearrange it, and add no copy.
- **Ready for 1,000 people (23 Dec 2026):** never ask for `days` or `cards` without a trip: RLS then reads every row anyone has (Journeys embeds days on trips). In a policy, call `(select auth.uid())` and `(select admin_view_trip_id())`, never bare (migration 040). The whole app buys photos for at most PLACES_A_DAY new places a day (places/photo/store `roomToday`).
- `/privacy` and `/terms` are public (middleware publicPaths) and must stay
  so: Google's OAuth review links to them. Delete account = Profile → two
  taps → `POST /api/account/delete` → `delete_my_account()` (definer, deletes
  cards/days explicitly since they don't cascade), storage cleanup, admin
  deleteUser. Sign-in by email = `signInWithEmail` (signInWithOtp) landing on
  the same `/auth/callback` as Google.
- **Place photos are fetched from Google ONCE, ever (1 Dec 2026, the Google bill).** November was
  4,543 Places Photo requests ($34.83 of $37.87) for ~200 new places: copies lapsed after 30 days, thumb
  and full were bought separately, and Find, stays, add-a-place and the front page asked Google on every
  open. Now EVERY photo goes through `lib/places/photoStore` (`placePhotos`, tested) via
  `app/api/places/photo/store.ts` (`storedPhotos`), keyed by GOOGLE place id in `google_place_photos`
  (service role only; migration 030): `slots` one per index tried, `{url, thumb}` or null = refused or
  failed, never asked again; `total` = how many Google has; `lease_until` = one fetch per place at a
  time. **Max 3 photos per place** (`MAX_PHOTOS`, `MAX_GALLERY`, `DEMO_GALLERY`). The thumbnail is the
  same Google image link with `=w320` (`thumbLink`), not a second request. Copies land in
  `place-photos/g/<gid>/` and are mirrored into every matching `places.photo_cache` with until 9999 plus
  `warmed`, so the screens that read that column load storage directly. Callers: `/api/places/photo`
  (by places.id), `/photo/warm`, `/api/places/photos?google_place_id&count` (pre-save screens; replaces
  `/photo/by-reference`, deleted), `api/find` thumbnails, `stays/_shared` `placeExtras`, `demo/photo`.
  **Never call maps/api/place/photo anywhere else** — the only call is `resolvePhotoLocation` in
  `app/api/places/photo/google.ts`, used only by the store. Google unavailable or over the daily quota =
  nothing recorded (another day tries). Brennan chose permanent copies over the old 30-day expiry
  (Google's terms only allow temporary caching) — his call, made 1 Dec 2026.
- No Sentry (it needs an account). Failures the app can't handle go to
  `public.client_errors` via `/api/errors`, posted by `ui/ErrorReporter.tsx`
  in (app)/layout. RLS is on with no policies: only the service role writes,
  and only SQL reads. Deduped per session, 5 per page load, 60 per user/day.
- Photos come in two sizes: `&size=thumb` (320px, cache key `t{index}`) for card rows and plan tiles,
  full 800px for the gallery and card sheet. Both come from ONE Google request (see above).
- `PlacePhotoGallery` reads `photo_cache` and points each `<img>` straight at our copy; slides without
  one POST `/api/places/photo/warm` once per session, which runs the store for up to 3 photos.
- `/api/embed` follows short links outbound, so it is signed-in + quota'd.
- **PRICING (30 Nov 2026, replaces the C$5 unlock for new buyers):** first journey free, then C$29.95 for one
  more journey (`users.trip_credits` +1) or C$70 once for every journey for a year (`users.pass_until` = a
  year on). Whoever bought the C$5 unlock (`has_paid`) keeps unlimited. Rules in `lib/paywall/allowance`
  (`PLANS`, `canCreateJourney(entitlement, owned)`, `unlimited`); the trigger (migration 029) allows
  owned < 1 + trip_credits, or a running pass, or has_paid. `/checkout?plan=trip|year` puts the plan in the
  session metadata; the webhook and /checkout/success both call `apply_purchase` (service role), which records
  the session in `purchases` so a payment counts once (`lib/paywall/purchase`). A session with no plan is the
  old unlock. `/pass` shows the two choices on their own page: the connector's create_trip (service role,
  which the trigger skips) checks the allowance itself and returns that link for the AI to hand over.
  Paywall copy is his mock: "Your first journey was on us" / "Guests are always free." / year pass first with
  "Best value". Apple Pay / Google Pay are a Stripe dashboard setting (Payment methods), not code.
- THE PAYWALL (Brennan asked, 24 Nov 2026; superseded above): the first journey is free, then a
  one-time C$5 unlocks every journey (CAD: Stripe pays out in CAD; live Stripe
  account activated 24 Nov 2026, webhook `roam-live-checkout`). Rule and numbers live in
  `src/lib/paywall/allowance.ts`; the real gate is the BEFORE INSERT trigger on
  `trips` (migration 021), which raises `PAYMENT_REQUIRED` for an unpaid owner
  with one journey already (sample journey excluded, service role exempt).
  `allowance.test.ts` reads the migration so the two cannot drift. Plan a
  journey checks up front and shows `JourneyPaywall`; copy-a-journey returns 402
  with `paywall: true`. Guests on someone else's journey never pay. `has_paid`
  is set by the webhook AND by `/checkout/success` (which asks Stripe about the
  session so the traveller never beats the webhook back to the paywall). Only
  the service role can write `has_paid` (migration 015). The middleware still
  gates on sign-in alone. Link to `/checkout` with `<a>` or `prefetch={false}`:
  it is a route handler that creates a Stripe session on every GET.

## What renders must never depend on `window`

Journey settings failed hydration on EVERY load (React #425 then #422) because
the share URL was built as `typeof window !== "undefined" ? origin/... : null`.
The server rendered "Make a link", the browser's first render said "Copy link",
React threw the server HTML away and re-rendered the subtree. Caught by the
error log on its first night (Sept 2026).

The rule: a value that decides what is DRAWN must be identical on the server and
in the browser's first render. Anything needing `window`, `localStorage`,
`Date.now()` or a random value belongs in an event handler or a `useEffect`,
never in the render path or a `useState` initialiser.

Still carrying the pattern, latent (only bites once a board background is
saved): `PlanBoard`'s `boardBg` useState initialiser reads localStorage.
`MapPinPopup` reads `window.innerWidth` during render but only ever renders
after a tap, so it is never in server HTML.

## A share link opens the itinerary, not a sign-in wall (Sept 2026)

`/journey/[token]` for a signed-OUT visitor renders `SharedItinerary`: the
days, the times, the places, and nothing else. The link is the secret and
holding it is the permission. Signed-in visitors still claim membership and
redirect into the app exactly as before.

NEVER add to that page: attachments (passport and payment details live in
flight confirmations), entry requirements, the budget, journey notes,
travellers' names or ages. The link is forwardable.

`force-dynamic`, so every open shows the current plan; `RefreshOnFocus`
re-fetches when the tab comes back, at most once a minute. Photos come from
`places.photo_cache` only — `/api/places/photo` needs a session and this page
has none. New tokens are 24 characters; the old 12-character ones still work.

## The Plan board's "Add another list" pane lives in the HEADER row

The desktop board is three sibling rows in one X-scroller — week bars, day
headers, columns — and every row carries the same leading slots at the same
widths so they cannot drift apart.

`AddListColumn` sits in the **day-header row** (`listHeaderCells`), positioned
`absolute top-0` inside a `relative` slot, with a plain spacer holding its place
in the columns row. Two reasons, both learned the hard way on 2026-09-06:

- **In the columns row it aligned with the first card, not with Day 1** — about
  100px too low — and it jumped 154px up the board every time a week folded,
  because the header row's height vanished with it.
- **It has to be out of flow.** In flow, opening the composer makes the pane
  110px tall, which stretches the header row and shoves every single column down
  the moment you tap it. `WeekFoldedCard` is out of flow in the week-bar row for
  exactly the same reason.

The pane's top now equals the day-header cell top (both 185px on a 12-day trip),
and when every week is folded it shares a top edge with the folded week cards.

The composer field is **15px DM Sans**, not `LIST_TIER2`. `LIST_TIER2` is 22px
Playfair italic — the style list *titles* render in — and setting an empty input
in it produced a huge box with a giant placeholder. The auto-grow cap is 63px,
which is three lines at 15px; it was 76px when the field was 22px.

The phone is untouched by all of this: there the pane is `fullWidth` and is a
swipe pane of its own, rendered from a separate `<AddListColumn fullWidth />`.

## A folded week is the same height as an open one

`WeekFoldedCard` and `WeekBar` must render at the same height. They share the
box exactly — `rounded-[9px]`, `px-[13px] py-2`, the same border, and the range
in 15px `font-display italic` — and differ only in width (`FOLDED_W` 140px vs the
full week span), background (white + `shadow-card`, so folded still reads as
closed), and the sign (`+` vs `−`). Measured live: both 41px tall, both at the
same top.

**Why it matters:** folded cards are `absolute` inside their slot, so they add no
height to the week-bar row. A folded card taller than a bar therefore does not
push anything down — it *hangs over* the day-header band below, and every top
edge on the board stops lining up. That is what a three-line folded card (~76px
against a 41px bar) did until 2026-09-06.

The face carries only the range and the `+`; 140px has no room for "Week N" or
the day count, and both live in the `title` and the `aria-label` instead.

There is **no `topOffset`**. An earlier version pushed folded cards down 12px when
every week was folded, to meet an "Add a list" rail that had 12px of its own top
padding. Both are gone: at bar height the chip already lands on the right line,
and with every week folded it shares a top edge with "Add another list".

## A trip gets ONE list, and it is called Logistics

Do not rebuild many-lists. The numbers that killed it (2026-09-06): three lists
had ever been created across thirteen trips, all Brennan's, no tester ever made
one, and both real ones were named **Logistics**. All seven cards in them were
**note cards** — packing, grocery list, travel confirmations, a house guide —
and two already carried checklists. Meanwhile the saved pile held 268 cards.

A list card and a saved card are the same row in the same table with the same
`interested` status; the only difference is whether `list_id` is set. **Ideas is
the unnamed list.** That is why a second named bucket earned nothing.

The cap lives in `handleCreateList`, not in the UI — `if (listsRef.current.length
> 0) return;` — so it holds on the phone pane too, which cannot be verified from
here. The desktop has no list composer at all: the `+ Logistics` chip in the
control row creates the column and then hides itself, since it has nothing left
to offer.

Rename and delete on the header still work. One column was the decision; a
frozen name was not.

**Why this mattered beyond tidiness:** the leading columns were the only part of
the board whose geometry varied, and they carry no week bar and no day header,
so the add-list pane belonged to no row. Level with Day 1 it looked sunken
against the weeks; level with the weeks it left a permanent gutter beside Day 1.
Capping at one column is what makes the board's left edge a fixed, solvable
shape. If a future change reintroduces variable leading columns, that whole
argument reopens.

## A height class is a promise the parent has to keep

Three separate bugs in one evening (2026-09-06), all the same mistake:

- **The day map** was `h-48` with the default `flex-shrink: 1`. 192px was a
  BASIS, not a floor, so as the list beside it grew the map was the thing that
  gave — scrolling to the bottom of a day squeezed it. Fixed with `flex-shrink-0`.
- **The journey-notes scroller** was `h-full` inside a flex item with no resolved
  height, so `height: 100%` had nothing to resolve against and fell back to auto:
  39 grocery items grew the list to 1948px inside a 561px box, which never
  scrolled and painted the add row over its own last lines. Fixed with
  `flex-1 min-h-0` in a real flex column.
- **The guide overlay's iframe** was `h-full` inside `Overlay`, which is
  `h-[92dvh]` on a phone but **`md:h-auto`** on a computer. A child asking for
  100% of an auto-height parent got nothing, and the sheet rendered as a stub
  with a squashed iframe. Fixed with an explicit `h-[72dvh] max-h-full`.

Before writing `h-full`, `h-[N]` or `flex-1`, check what the PARENT actually
guarantees. `h-full` needs an ancestor with a resolved height; `h-[N]` on a flex
item is only a starting size unless `flex-shrink-0` says otherwise; `flex-1`
inside an `h-auto` box collapses. Every one of these renders fine at the size
the developer happened to test and wrong at another — all three were found by
Brennan on his phone, not by me at desktop width.

## A card's time has one source: `cardTimes`

`src/lib/cardTime.ts` answers "when does this card actually happen". Everything
that shows or sorts a card time goes through it — the agenda's `agendaOrder`,
`CardSurface`'s `rail` chip and `timeRange`, the board's card face.

This exists because a flight that takes you somewhere is stored as when you
LEFT. Rome day 1 holds 19:45 (leaving Toronto) → 10:20 (landing in Rome) and
read "7:45 PM" at the bottom of the arrival day.

Two traps, both paid for on 2026-09-07:

- **"For an arriving flight, use end_time" is wrong on this data.** Rome, New
  York and Palm Springs store departure → arrival, but Australia and Costa Rica
  store the LANDING → the hotel arrival, and already read correctly. The test is
  card-local: a `departure_time` detail equal to `start_time` means start_time
  is a departure. It is deliberately strict about 24-hour format, because "4:00"
  on the New York flight home means 4 PM.
- **The chip and the subtitle read from different places.** The first fix routed
  `timeRange` and the sort through `cardTimes` but left `rail` on
  `card.start_time`, and shipped a card showing two different times. If you
  change what time a card reports, grep for every read of `start_time` on that
  surface before building.

## `places.photo_count` is a generated column

Four bytes saying how many photos `details.photos` holds, so a board can know a
card has a second photo without shipping the references — they average 6.4 KB
per place, about 375 KB of unused text on a twelve-day board. Select it
alongside the other place fields; never select `details` just to count.

## Check `document.visibilityState` before believing anything about the map

Mapbox paints nothing and adds no markers in a hidden tab. A Chrome MCP tab is
hidden whenever its window is behind another app — which is most of the time.

On 2026-09-07 this produced "0 markers" from DOM queries and a blank grey pane
in a screenshot. I first reported a shipped regression, then talked myself out
of it, and BOTH readings were guesses off a hidden tab. The revert settled it:
Rome day 1 came back, so passing `bounds` + `fitBoundsOptions` into the Map
constructor really was breaking days whose pins span a long way — Rome day 1
runs from Fiumicino at 12.25 to the centre at 12.50, and Mapbox throws "cannot
fit within canvas" when the padding will not fit the container it has at
construction time. If the day framing is attempted again, set a plain centre
and zoom and fit AFTER load; never fit in the constructor.

So: before concluding a map is broken, read `document.visibilityState`. If it is
`"hidden"`, the observation is worth nothing. Note that page SCREENSHOTS are
still valid for ordinary DOM and CSS — only WebGL needs the tab visible, so the
Plan board can be checked this way and the map cannot.

## Every push is checked by GitHub Actions

`.github/workflows/ci.yml` runs `tsc --noEmit`, `npm run lint` and `npm run
build` on every push to main. It takes under two minutes — quicker than the
local build, because the runner caches npm.

**It deliberately has no secrets.** The twelve environment variables are
placeholders (`https://placeholder.supabase.co` and friends). The build needs
them to exist, not to be real: every route touching Supabase, Google or Stripe
is server-rendered on demand, so none is called at build time. Verified by
building locally with placeholders — 36/36 pages, exit 0. Keep it that way. A
rotated key can then never turn the checks red, and anything genuinely needing
a live key is caught by Vercel's own build immediately after.

Do not treat this as a substitute for the local gate before pushing — it runs
after the push, so a red run means bad code is already on main. That gate is
`npm run checks`, and `.githooks/pre-push` runs it for you.

What it catches: unused imports, type errors, lint errors. What it does NOT
catch: layout and behaviour regressions, which build perfectly cleanly. The
three reverts of 2026-09-07 were all that second kind.

## A Free Supabase project pauses after seven quiet days

`.github/workflows/supabase-keepalive.yml` runs a `select ... limit 1` against
every Free project once a day, so the inactivity clock never reaches seven.

Ant Wilson's scan flagged `elevate-map` on 2026-09-02 and again on 2026-09-09.
That project is not Roam — it is the Elevate map, 16,353 customer locations and
125 technicians — and it is the one with no daily traffic to keep it warm. Roam
is in the same matrix because a travel app whose owner goes travelling is
exactly the app that stops being used for a week.

It has to be a **query**, not a ping of the domain. PostgREST reaches Postgres
to answer a select; nothing that stops at the edge counts as activity. RLS is
left alone — an empty `[]` is a good answer, because the point is that the
query ran.

The keys are **repository secrets, not inline**, and this is the one decision
worth not undoing: bdirenfeld/roam is a PUBLIC repository. Roam's own anon key
is already in the browser bundle and would cost nothing to commit, but
elevate-map's is not Roam's to publish. `SUPABASE_KEEPALIVE_KEY_ELEVATE_MAP`
and `SUPABASE_KEEPALIVE_KEY_ROAM` under Settings → Secrets and variables.

**A missing or rotated key fails the job on purpose.** The failure this guards
against is silence: a keep-alive that quietly stopped working months ago is
worse than none, because you believe you have one.

Two things end it without a word: GitHub disables scheduled workflows in a repo
with no commits for 60 days (Roam is pushed to constantly, so this is theory),
and a paused project is only recoverable from the dashboard for 90 days —
after that the data is download-only. The real fix is Pro on the org; this is
the free one.

## The day template is gone — do not bring it back

Removed 2026-09-07 (058879f). It never scaffolded *a* day; it bulk-inserted
"Arrival / Check-in / Morning Coffee / Lunch / Aperitivo / Dinner" onto every
day of the journey at once. One person outside the family ever used it: a
five-day London trip, 23 blank timed rows in a single second, none filled in,
never returned.

An empty day now falls through to the dashed drop target and the `AddPlaceRow`
that were always underneath it.

**Place-less timed cards are NOT template leftovers** and must keep working —
33 of them across five journeys carry plans with no address ("Pool, pack, early
bath", "Finn: drop-off before the airport"). `FullMapClient`'s `isSkeletonCard`
title filter also stays: London's 23 rows are still in the database and are
someone else's data.

## ErrorReporter's IGNORED list

`ui/ErrorReporter.tsx` drops matching messages in the browser so they never
reach `/api/errors`. It holds one pattern: supabase-js's "Lock broken by
another request with the 'steal' option", which was four of the twelve rows in
`client_errors` and has never corresponded to a real fault.

Add to it only after seeing a pattern in the table AND establishing it is
benign. A real fault silenced there is invisible, and this log has already paid
for itself once — it is what found the settings hydration failure.

## Tests: `npm test` (vitest)

`vitest.config.ts`, tests colocated as `src/**/*.test.ts`. `npm test` runs them
in about two seconds; the checks workflow runs them between lint and build.
`npm run test:watch` while working.

Four conventions, all of which have a reason:

**Write the test that would have failed before the fix.** Taken from Don's
quality-gate doc (`Downloads/codex-pre-pr-high-recall-quality-gate-v2.md` §9,
the same doc roam-ship §8's lenses came from). A test asserting a page loads
proves nothing here. The first two suites cover the two pieces of logic with
the worst history: `resolveDefaultDay` and `cardTimes`.

**Prove it fails.** Break the function on purpose, watch the test go red,
restore, watch it go green. A test that has never failed is a test you have no
reason to trust. Both suites were confirmed this way.

**Fixtures are copied out of the live database, not imagined.** The flight
fixtures are real rows. This matters more than it sounds: the flight bug
existed *because* all flights were assumed to be stored the same way, and they
are not — Australia and Costa Rica hold the landing in `start_time`, Rome and
New York hold the departure. Invented fixtures would have agreed with the
broken code. Query the table, then write the test.

**Awkward rows earn their own test.** New York's flight home stores 16:00 with
`departure_time: "4:00"`; Palm Springs stores `"TBD, around midday"`. Those are
where the loose-matching bugs live.

`describe`/`it`/`expect` are imported explicitly rather than enabled as
globals, so `next lint` needs no extra configuration. Tests run at
`TZ=America/Toronto`, pinned in the config: GitHub's runners are UTC, where
local and UTC agree and the late-at-night date case would pass either way.

No jsdom, no React testing library, deliberately. Everything covered so far is
a pure function over a row shape, and the failures worth catching are ordering,
time and column-name failures, which are cheapest to pin at that layer.


## One ordering rule: `lib/agendaOrder.ts`

A day has two readers — the owner's agenda and the read-only itinerary a guest
opens from a share link — and they must order cards identically. They did not
until 2026-09-07: the guest page had its own copy that read `start_time`
directly, so an arriving flight sat at its takeoff time. Rome day 1 showed
"Flight to Rome" fourth, between the aperitivo and dinner. New York's shared
link had it wrong too, and that one is genuinely shared.

Both now call the exported `agendaOrder`. **Never write a second copy of this
rule** — two copies is exactly how they came to disagree.

`cardTimes` takes `TimedCard`, a structural shape, not a full `Card` row: the
guest page selects a narrower projection, and casting it to `Card` would hide
precisely the sort of mismatch this is meant to catch.

**Sorting and labelling must come from the same source.** The first fix changed
only the sort, so the flight jumped correctly to the top of the day and was
then labelled with its takeoff time — sorted by landing, labelled by
departure, which reads worse than the bug it replaced. It was caught on the
live page, not in review. If a time decides an order, it must also be the time
shown.

## The schema snapshot, and refreshing it

`lib/schemaSnapshot.ts` holds the live public schema, the storage buckets, and
the foreign keys pointing at `trips`. `schemaContract.test.ts` checks every
`.select()` and `.from()` in the app against it; `deleteJourney.test.ts` checks
that nothing is orphaned when a journey goes.

**Refresh the snapshot in the same change as any migration**, not afterwards —
the SQL to regenerate each block is in the file's comments. A stale snapshot
makes the tests lie in both directions.

Why it exists: PostgREST does not throw on a wrong column name. It returns
`{ data: null, error }`, and a caller reading `data` without checking `error`
renders an empty screen rather than a failure. The guest itinerary once asked
`days` for `title` and showed a journey with no days at all.

On its first run it found two faults that had been live for weeks —
`trips.kanban_background_url` (a column that never existed) and the
`trip-covers` bucket (never created). Both are fixed; the point is that neither
had ever failed loudly.

## Storage buckets

Three: `card-attachments` (private, 10 MB, PDF + images), `place-photos`
(public, 5 MB — 30-day cache expiry is a Google terms requirement, never make
it permanent) and `trip-covers` (public, 10 MB, images incl. HEIC/HEIF because
iPhones hand those over unconverted).

Write policies on `trip-covers` are **owner or cohost**, matching the two
`trips` UPDATE policies exactly. Nothing in the app writes to it any more:
**changing a journey's cover was removed on 6 Oct 2026** (Brennan: "changing the
cover isn't needed; covers are picked from the destination" — 16 of 20 journeys
used the automatic photo and nobody had ever uploaded one). The card ⋯ menu,
the Settings hero (now a plain picture) and the dead paste-a-URL sheet in
NewJourneyForm went with `TripCoverEditModal`. Covers come only from
`/api/trips/fetch-cover` (Unsplash, lib/coverQueries); existing
`cover_image_url` values are untouched. Do not bring an editor back unless he asks.

**Deleting a journey does not delete its files.** `card_attachments` rows go by
CASCADE, but the objects stay in the bucket, and the same now applies to a
cover. 2 orphaned files, 114 bytes, as of 2026-09-07 — real but not yet worth
code. Worth revisiting if attachments get used in earnest.

## The shared page is the product, not a fallback

`/journey/[token]` renders for a visitor with no account. Brennan has almost
never seen it, because he is always signed in — and it is the page that gets
forwarded into a family group chat, so it is the one that has to work.

**Why Roam exists** (his words, Sept 2026): Costa Rica in March, everyone asking
the same questions every day, nobody with a central place to get answers. The
audience is the passenger who wants to show up and be told where to be — not a
collaborator. Do not build reciprocity into this page. It is deliberately
one-way. Guests read; they do not react, reply or edit.

He does want people to sign in eventually, so the free page answers **today's**
questions and no more: the plan, the notes, where you're staying, what you need
to enter the country. The map, Bookings, Ideas, editing and having the journey
without the link all stay behind signing in.

What it shows and why:
- **Card notes** — `details.notes`, 262 cards, ~85k characters. The answer to
  "what is this and why are we going". Markdown syntax is stripped, not
  rendered (`plainNote`): bold, headings, bullets, checkboxes are the four
  things actually typed.
- **Opens on today** via `DayHeading`, a client component. Today is decided in
  the BROWSER — a Vercel server is UTC and calls it tomorrow from 8pm Eastern —
  and the badge renders only after mount so the server and first client render
  agree. Do not move this to the server.
- **"Good to know"** — accommodation, then entry rules folded behind a
  `<details>`. Folded because measurement: open, Tuscany's seven lines ran 416px
  and pushed the first card to 902px, past the fold on a phone. Entry rules are
  read once; the plan is read daily.

**Still withheld, deliberately:** attachments (flight confirmations carry
passport and payment details), the budget, travellers' names and ages. **Booking
numbers too (7 Oct 2026, re-audit):** a hotel note carried "Expedia For TD itinerary:
7354…", which with a surname opens the booking. `lib/share/bookingNumbers`
`guestCardText` is the only door from `details` to the page — title, notes, named,
nothing else (never `details.confirmation`) — and strips confirmation / itinerary /
booking / reservation / PNR / record-locator numbers and 8+ digit runs on the server.
Its test fails if `page.tsx` reads `details` any other way. Notes and
entry rules were withheld under the same blanket rule until Sept 2026 and should
not have been — checked first: all 262 notes carry no secrets (the habit is
already "code stored separately"), and `trip_entry` holds public government
rules whose only personal column is nationality.

**To see it: Settings → "Copy link · Preview".** Preview opens `?preview=1`,
which renders the guest page for a signed-in caller and deliberately does not
claim — no `trip_members` row is written. Before this existed the only way was
an incognito window, which is why the page went unlooked-at for months.

**Measure this page before and after any change to it.** It has no session, so
the phone-popup trick does not apply — use the Claude Browser pane, which is
session-less, with `resize_window` to mobile.

## The test ratchet

`src/lib/libCoverage.test.ts`: every module under `src/lib` that exports a
function needs a sibling `.test.ts`. The 44 that predate it are listed as
GRANDFATHERED. A new module cannot join that list by accident — you have to open
the file and type its name, which makes it a decision rather than an oversight.
Writing a test for something on the list fails a second check until you delete
its line, so the list only shrinks.

**Its companion rule: pure logic goes in `src/lib`, not inside a component.**
`plainNote` was written inside `SharedItinerary.tsx`, where the ratchet could
never have seen it. Extracting it is what makes the guard reachable.

Why it exists: the suite was written on 2026-09-07 on the rule "write the test
that would have failed before the fix", and four changes shipped the same
afternoon with no tests, including two new pure functions. The rule was fine;
nothing was enforcing it. Also in roam-ship §4b.

## Where to stay (Sept 2026)

The menu row (owner only) links to `/trips/[id]/map?stays=1`; `FullMapClient` reads the
query, opens `WhereToStaySheet` (a half sheet, `z-[60]`, 46dvh / 88dvh on the handle) and
draws the candidates as lettered pins with `makePinElement(…, { label })` beside the
journey's own pins. No rings, no shading — the cluster is the recommendation.

**Data:** `stay_briefs` (one per journey, the last run: `brief` jsonb + `area_text` +
`split_text`) and `stay_candidates` (lettered rows; `status` candidate | saved | chosen |
rejected; `reject_reason` too_far | too_dear | not_our_look | doesnt_fit; `drive` jsonb
`{ hours, line, minutes }`). Both CASCADE on trips and are in `schemaSnapshot`.

**Pure logic in `lib/stays`** (all tested against the Tuscany journey's real pins):
- `brief.ts` — evening pins (≥17:00) set the radius (15 min); day-trip pins set the side;
  the airport is its own anchor; stay days = days with nothing placed before 16:00; fit is
  a floor from `party_ages` (bedrooms = ⌈adults/2⌉ + ⌈kids/2⌉, baths = ⌈total/3⌉); a
  day-trip cluster on 2+ days ≥50 km from the evening centre is a split candidate.
- `drive.ts` — return hours × days visited; `driveLine`; `driveDelta` (≥1 h only).
- `price.ts` — nightly from a total; scores carry the site's scale (Vrbo /10, Airbnb /5).
- `text.ts` — the three sentences and the review tells. No label introduces a line.

**Routes** (`app/api/stays`, all behind `requireUser` + quota): `search` (saved stays +
Google lodging near the evening centre + Distance Matrix + review tells; re-runs carry
saved/chosen rows forward and never re-propose a rejected place; `too_far` tightens the
radius); `choose` (check-in 15:00 on day 1, check-out 10:00 on the last day, other stays
on those days set to `cut`, `trips.accommodation_*`, the Estimate's `nightlyRate` when a
price exists; `DELETE` with the returned payload undoes all of it, including a place it
created); `mark` (save → an ordinary interested card; reject → status + reason).

**Every journey, not one.** `lib/stays/journeys.test.ts` runs the brief over
`lib/stays/fixtures/journeys.json` — every journey's placed pins, archived ones too —
and asserts what a person would laugh at (an anchor in another country, a street name
as a town, an airport that is the home airport). The first tap on Japan after a
Tuscany-only verification read "Kagoshima 21 h 44 · adds 13 hours of driving"; the
fixture pull also found Australia's and Costa Rica's airports stored as
`flight_arrival`. Refresh the fixture when journeys change (roam-ship §3 has the pull).

**Limits, by design:** no sign-in to any listing site (Brennan). Google candidates have
rating, reviews, drives and review tells but no beds/baths/pool/AC/price — the sheet
shows the party's floor ("Needs 4 bedrooms and 3 baths") instead. A candidate with a
`total` (from a listing) is what the price line and the Estimate hook wait for.

**The phone map filter stays pills (10 Sept 2026).** A short Filter sheet with
sub-type rows and counts was built and reverted the same morning (80b90c5 →
0184ffc). Brennan: "I like the filter the way it is right now, on top of the map
and not taking up any space… that level of detail is the kind of thing you do on
your desktop." What was actually wrong was the tap: pressing Food removed the
food instead of showing it. The pills now NARROW — everything showing → tap Food
→ only food; tap Activity too → both; tap the last one selected → everything
back — and the collapsed button carries a sienna count when the map is narrowed.
Do not rebuild the sheet, or put sub-type filtering on the phone, unless he asks
for it by name. Sub-types stay on the desktop sidebar.

### Links out of a stay card (Sept 2026)

`src/lib/stays/bookingUrl.ts` fills the journey's dates and party into a
listing link before it opens. Two traps behind it, both found by loading the
URL rather than reasoning about it:

- **Google Travel ignores dates.** `google.com/travel/search?q=…&checkin=…&checkout=…`
  loads, looks right, and shows *tonight for two people*. It is the obvious
  choice and it is wrong. The price fallback is Booking.com's
  `searchresults.html`, which honours `checkin`/`checkout`/`group_adults`/
  `group_children` and one repeated `age` per child.
- **A host we do not recognise keeps its URL untouched.** A wrong parameter is
  worse than none: it silently changes what the page shows.

A stay row can have no price for two different reasons, and the card says
which — a place that was never on a booking list (his saved villas, anything
off the map) versus a listing with no rate for those nights. Never show a
blank where a price would go.

### Must-haves on a stay search (Sept 2026)

One optional free-text line next to Run again, never a gate before the first
search. `src/lib/stays/wants.ts` reads it: words a listing can actually answer
(`pool`, `ac`) become must-haves, and the whole line is folded into the search
text so the results lean the right way.

**Three states, not two.** A pool is confirmed present, confirmed absent, or
not listed. Only *confirmed absent* is dropped. "Not listed" keeps its place
and the row carries a "Pool not listed" flag — treating it as a failure would
empty a list like Tuscany's, where no row carries amenity data at all. Amenities
come from SerpApi only; rows from Google Places or his own saved stays have none.

The line is stored on `stay_briefs.brief.wants` (JSON, no migration) so Run
again never makes him retype it.

### Rendering tests (Sept 2026)

`vitest.config.ts` once said "no jsdom and no React testing library ... the
bugs this suite exists to catch were never rendering bugs". That was wrong.
On 11 Sept Brennan found four faults in a row by opening the app while 228
green tests said nothing: a render loop that fought the map's pinch, a touch
and a click both firing so the sheet would not pull down, a blank white list
while a base searched, and one base showing another's copy.

**Every test lived in `src/lib` and called a pure function.** The suite could
not render, click, or run a route. Two things came out of it:

- **Logic that decides what the user sees belongs in `src/lib`, not inside a
  route handler.** "Which offers become rows" sat as a filter chain inside a
  450-line route and nothing could call it — which is how a villa sleeping six
  reached a list for seven. It is `lib/stays/pickOffers.ts` now, and its
  `dropReason()` names the rule that fired so a test can assert *why*.
- **A `*.test.tsx` with `// @vitest-environment jsdom` renders for real.**
  `src/components/map/WhereToStaySheet.test.tsx` is the pattern: mock
  `@/lib/supabase/client`, `useToast` and any child sheet, then drive it with
  `userEvent`.

Two traps. Testing Library only auto-cleans when the framework's globals are
on, and this repo imports `describe`/`it`/`expect` explicitly — without the
`afterEach(cleanup)` in `src/test/setup.ts` every test leaves its render
mounted and the next one fails with "found multiple elements" on a component
that is fine. And jsdom costs ~65s of startup on the first rendering file.

**Still uncovered: the map.** Mapbox does not run in jsdom.

### Tests that go looking (Sept 2026)

Two suites invent the case instead of waiting to be shown one. Add to them
rather than only writing a regression test after Brennan finds something.

- **`src/lib/stays/invariants.test.ts`** generates 2,000 journeys from a seeded
  PRNG — parties of 1–9, trips of one night to two months, pins from one street
  to a continent, scheduled and not — and asserts what can never be false: base
  nights sum to the journey's, no anchor weighted zero, no label starting with a
  digit, a price window exactly as long as the trip, and no sentence containing
  `undefined`, `NaN` or "0 days". **It also asserts what it explored** (how many
  multi-base, how many big parties, how many long trips) so weakening the
  generator fails the test rather than quietly making it decoration. A seed
  replays a failure exactly.
- **`src/components/map/WhereToStaySheet.sweep.test.tsx`** renders the sheet in
  twelve states and checks four screen-level rules: nothing reads `undefined`,
  no two visible rows share a letter, every button has an accessible name, and a
  price always matches the nights beside it.

The sweep earned its place immediately: it found that a SINGLE-base journey took
its night count from the trip's dates rather than the base's. Identical in
normal use, divergent the moment a journey's dates are edited after a search —
"for 13 nights" beside a price quoted for 11.

## Rules that are prose here and a test there (`lib/houseRules.test.ts`)

A rule written only in this file is remembered when somebody happens to read
that paragraph, which is not the same as always. Three of the rules above are
also assertions now, each naming the failure that bought it:

- **`void` on a Supabase builder** — no `void` in front of a chain containing
  `.from(` or `.rpc(`, because that sends no request at all.
- **One ordering rule** — exactly one `agendaOrder`, and no other comparator
  that reads `start_time`.
- **Overlay-hosted screens** — a screen that takes `variant="overlay"` never
  puts `h-full` in a className that also carries `flex-col` or `min-h-0`.

The third one was not decoration: it found **four live violations** the day it
was written — `ProfileForm`, `NewJourneyForm`, `TripSettingsClient` and the
settings loading frame all sized their overlay root `flex flex-col h-full
min-h-0`, the exact spelling the Estimate was fixed away from in `a967532`.
Latent on a phone (the card's 92dvh is a real height, so both spellings
resolve the same) and live on a desktop.

**When you would add a rule to this file, ask first whether it can be an
assertion.** Ship the guard; leave one sentence here pointing at it. This file
went from 1,381 words to 10,368 in a month, and a rule nobody can run is the
cheapest kind to write and the most expensive kind to rely on.

Discovery is by token, not by a hand-kept list — any file mentioning
`variant="overlay"` is an overlay-hosted screen — so a new screen is covered
the day it is written. A guard that needs a list to be updated is a guard that
goes stale in the same way the prose did.

## `npm test` is green and `tsc --noEmit` is not the same question

`src/lib/ui/layers.test.ts` shipped on 11 Sept spreading `matchAll`, which this
project cannot compile: no `target` is set, so TypeScript uses ES5 and refuses
to iterate the iterator `matchAll` returns. Vitest transpiles with esbuild,
which does not care, so all 375 tests passed while the Checks workflow went red
on `tsc --noEmit` and stayed red for a day.

Run **all three** before pushing — `npx tsc --noEmit`, `npm test`, `npm run
build`. Any one of them passing says nothing about the other two.

## Looking at the phone without the phone (`npm run shot`)

`scripts/shot.mjs` opens a real Chromium at **390×844 with touch** and writes a
PNG, so a mobile layout can be looked at before it is pushed rather than after
Brennan finds it.

```
npm run shot -- /trips/<id>/days/<dayId>        # phone, the default
npm run shot -- /trips/<id>/plan --wide         # 1280, the same question again
npm run shot -- https://…/journey/<token>       # no session needed
npm run shot -- /trips --full                   # whole document, not the fold
```

It prints the three numbers that catch what this repo actually ships: viewport
width, document width × height, and HTTP status. **A document wider than the
viewport at 390px is always a bug**, and a document far taller than its content
is the escaped-Mapbox-marker signature from `bc5f376`.

**The session.** Most of the app is behind Google sign-in and a script cannot
do an OAuth dance, so sign in once: `npm run shot:login` opens a headed browser,
waits for you to land inside the app, and saves the cookies to `.auth/roam.json`
(git-ignored). Every later shot reuses it. A remote container has no browser to
sign in with — public pages still work there, the signed-in app does not.

**Playwright is deliberately not in `package.json`.** `npm ci` in the checks
workflow would pull a browser on every run, and that workflow's value is that it
finishes in under two minutes. It is a local tool: `npm i -D playwright &&
npx playwright install chromium`. Claude Code's containers ship one globally and
the script finds it.

**Two things it cannot do**, and saying so is the point of writing it down:
press-and-hold is still Brennan's thumb, and a container that blocks
fonts.googleapis.com renders in fallback faces — the script detects that and
says the type is not the real type, because otherwise the hydration error it
causes gets diagnosed as a bug in the page. It also does not replace `document.
visibilityState`: Mapbox paints nothing in a hidden tab, and a headless shot is
not a hidden tab, but a screenshot of a map still deserves the same suspicion.

This does not make a mobile change verified. It makes it *looked at*, which is
the step that was missing.

## The enrichment call needs a session, not a key (`npm run import:places`)

`/api/places/bulk-import` authenticates with the cookie-based SSR client, so
the trip-import skill's standing instruction is to have Brennan paste a `fetch`
into his browser console. That is where the pipeline stops — on 3 Sept a Palm
Springs import reached "42 places need enrichment via app endpoint; awaiting
user console paste" and never finished. It was not blocked on a decision. It
was blocked on a person being at a desktop with the right tab open.

```
npm run import:places -- ChIJaaa ChIJbbb
npm run import:places -- --file=ids.txt --type=activity --subtype=guided
```

It opens the app with the session `npm run shot:login` already saved and makes
the same fetch the console would have, from the app's own origin: same cookies,
same RLS, same quota, same 401 when it expires. It batches at the route's hard
cap of 50, prints each row as `+` (new) or `=` (already had a row), names the
reason for every failure, and writes the `place_id`s to
`.shots/imported-places.json` because that is what the SQL step needs next.
Re-running is safe — an existing row costs no Google lookup.

**A shared secret was the other way to do this, and it is the wrong way.** An
env-var API key mapped to a user id would work headlessly in a container, which
is genuinely more than this can do. It would also be a second authentication
path into a spending route, in a public repository, that no other part of the
app has — permanently, to save a login that lasts weeks. The session was always
the right credential; it just needed something other than a human to carry it.

The skill still says "there is no service-key path — do not try to fake one",
which remains true, and should now add: **there is a session path, and it is
`npm run import:places`.** That text lives in the account's synced skills, not
in this repo, so it has to be edited there.

## The checks are a gate now, and a red main says so (`npm run checks`)

Two changes, both bought by the same episode: main went red on 11 Sept and
stayed red for **nine commits**, and nobody noticed.

**`npm run checks` runs all four steps and does not stop at the first
failure.** Type check, lint, tests, build — about 90 seconds, or
`npm run checks -- --fast` for the first three in thirty. GitHub stops a job at
its first failing step, which is what hid the real picture: the type check
failed on one line of `layers.test.ts`, so lint, tests and build never ran, on
that push or the eight after it. The app was building perfectly the whole time
and nothing said so. **Which steps PASSED is the useful half of a red run** — a
lone type-check failure in a test file is a small fix, not an outage.

`.githooks/pre-push` runs it before the push rather than after. It is versioned
in the repo and `npm install` points git at it (the `prepare` script sets
`core.hooksPath`), so a fresh clone has it. `git push --no-verify` skips it, and
that should feel deliberate.

**The workflow now reports every step and gates at the end** (`Verdict`), so one
red run names everything that is wrong at once.

**A red main opens an issue, and a green main closes it.** One issue, labelled
`ci-red`, assigned to the owner; a run that is still red comments on it rather
than opening a second. An issue sends an email and shows on the repo, neither
of which needs anyone to think of opening the Actions tab. The step is
`continue-on-error` on purpose — **a notifier that cannot post must never turn a
green run red**, which is the disease, not the cure. If the token cannot reach
issues it says so in the job summary instead.

**The alarm's own first version failed silently**, which is the lesson twice
over: its heredoc terminator sat indented, and a heredoc terminator has to be
at column 0 — inside a YAML block scalar it cannot be. The script died on a
syntax error, and because the step is `continue-on-error` the job reported
SUCCESS. Caught by reading the log, not the tick. Two things came out of it: a
second step raises a `::warning::` annotation when the notifier does not
succeed, and `houseRules.test.ts` now runs `bash -n` over every `run:` block in
every workflow. Nothing else runs a workflow's shell until it is pushed, so
that one second of parsing is the only check it ever gets.

The deeper point, worth keeping: **a check that is red every time is not a
check.** A real breakage then looks identical to the noise you have already
learned to scroll past. Red-after-green is a signal; red-after-red means the
alarm itself needs fixing first.

### The journey already knows where you sleep (15 Sept 2026)

`lib/stays/ownStays.ts` holds two decisions the search route used to get wrong
about places Brennan saved himself, both found by reading the live rows rather
than the code:

- **`bookedStay()`** — a stay-type place scheduled on a day (`in_itinerary`),
  or the one `trips.accommodation_name` names, is the journey's stay. The
  search writes it `chosen`, exempts it from every cull and never marks it
  seen. Five of nine journeys had their real stay sitting as an unpriced
  candidate, and two (Montecito Inn, Villa Bottino) had been pushed to
  "seen". A saved idea that merely holds a `day_id` is NOT booked — Japan's
  31 pins all hold day one.
- **`pickSaved()`** — his own places take at most `MAX_SAVED_ROWS` (2) rows:
  chosen and hearted always, then the nearest to the base. Tokyo had four
  saved hotels, which left the search one slot forever and none of the four
  priced. And a place merely *saved* now goes through the drive rules like
  any other; only chosen and hearted are exempt.

`lib/stays/stayRows.test.ts` runs both over `fixtures/stayRows.json` — every
journey's `stay_candidates` plus the stay-type places on its itinerary, pulled
from the live database. Pull it again when journeys change; the query is in
the `roam-stay-audit-2` memory. Same lesson as roam-ship §10: the list, not
the rule.

**Windows checkout trap:** `scripts/import-places.mjs` starts with a shebang,
and git converts it to CRLF on Windows; esbuild then cannot strip it and
`importIds.test.ts` fails with "Invalid or unexpected token" here while the
Linux CI is green. Fixed 26 Sept 2026: `.gitattributes` now has `*.mjs text
eol=lf`. An old checkout keeps its CRLF copy until the file is checked out
again (`rm` it, `git checkout -- <file>`); `git ls-files --eol '*.mjs'` should
say `w/lf` for every one.

### Paste a listing, and how wide the search looks (15 Sept 2026)

Brennan: "how do we get the API to search all the listings" — he thought it
was built. What is built: SerpApi Google Hotels, both inventories (hotels and
vacation rentals, which is where Vrbo / Booking homes come from). What no API
reaches: Airbnb (no API, not on Google), anything outside Google's top results
for the place, and any calendar a host has not opened. Two answers shipped:

- **Pages.** Google returns ~18 a page; the search read one. `inventoriesFor()`
  now says how many pages each inventory gets (`PAGES_WANTED` 3 for the kind
  the journey wants, `PAGES_OTHER` 1) — four SerpApi credits a run instead of
  two, deduped on the name. Probed on Lucca: 18 + 18 + 18, all priced.
- **`POST /api/stays/add`** — paste a link. `lib/stays/pasted.ts` cleans the
  URL, names the site, reads a name out of a page title and parses the price
  he typed. The page is fetched best-effort for `og:title` (4 s): **Vrbo
  answers with a title and a photo and no coordinates; Booking returns a bot
  wall; Airbnb a 3 KB shell** (probed 15 Sept 2026) — so Google Places
  `findplacefromtext`, biased 60 km around the base, is what locates it, and
  the price is whatever he saw on the site. The row arrives `feel: "up"` so
  every later run keeps it and no cull touches it. `DELETE` with the id is
  the undo. `freeLetter` lives in `_shared.ts` now (mark and add share it).

### Nights per base, and "seen" is history not a filter (15 Sept 2026)

- **`trips.stay_nights`** (migration 012) is his split by base label,
  `{"Tokyo": 5}`; `applyNightsByBase()` in `lib/stays/brief.ts` lays it over
  the pin-count guess so the nights always sum to the journey's. Set from the
  steppers under the base switcher (`PATCH /api/stays/nights`); the sheet then
  re-runs EVERY base, because the remainder moved too. **Any new column must
  also go in `lib/schemaSnapshot.ts`** or `schemaContract.test.ts` goes red.
- **A place shown before is no longer skipped.** Only `rejected` keeps a place
  off the list; `seen` rows survive as history under "N earlier" and any old
  seen row for a place back on the list is deleted so it is not listed twice.
  `fillOffers` ranks: priced first, then the wanted kind, then score × log
  reviews — novelty moves nothing. `spentByBase` is always false now; the
  "nothing new" confirm in the sheet is dead code awaiting removal.

### The stay card: one decision (15 Sept 2026)

Mock approved, copy his: **"Stay here"**, chosen reads **"Staying here ✓"**, the
way back is **"Not here"**. There is no Save button any more — the heart is
"keep it": `mark` action `heart` on a candidate row now also creates the place
and an `interested` card (what Save wrote) and sets the row `saved`; un-hearting
takes nothing off the map. `mark` action `unchoose` is the way back from Choose
however long ago it was chosen: deletes that place's `details.stay` cards,
clears `trips.accommodation_name` if this stay gave it, drops
`basis.accommodation` when no chosen row is left, keeps the row `saved` +
hearted. The list row is unchanged (heart and ✕ only); the decision lives on
the card. Do not re-add a Save button or a second Choose door.

### The Essentialism pass (15 Sept 2026)

Brennan's lens, from McKeown: what is the one thing a screen is for, and how
many things stand between the person and it? The Where-to-stay sheet had
ELEVEN before the first row and he called it cluttered in two seconds. Now
four: title, tabs, rows, one footer line. What went, and where:
- The area paragraph is gone. Only a sentence ending "your call" survives
  (`lib/stays/sheetCopy.ts` → `decisionLine`). The rest was said on the tab
  or the card's price line already. Do not bring the paragraph back.
- The nights line is gone; nights ride in the terms line and are set behind
  "Change" alongside the must-haves and the budget.
- The row has only the ✕. The heart lives on the card.
- Paste a listing · N earlier · Start over sit behind one "More ⋯".
- A saved row with no price reads "No price on hand." — general; the earlier
  ruling stands that we never claim a place is unlisted.
roam-ship §3b now carries this as lens 9, with the count as the score.

### Reverted 15 Sept 2026: the day-view fold, and the card sheet's ⋯ move

Built and reverted the same day. The day map folded to a pill on the strip
(numerals only while it showed) and the card sheet's Attachments / Link-place
icons moved under ⋯. Brennan on his phone: with the map folded "it's kind of
hard to know what's important… there's no contrast between anything"; the
menu mid-sheet was "very confusing"; and then: "I'm wondering if all these
changes are necessary at all… revert." The day map is always on; the card
sheet's glyph row is at the top with all its icons. **Do not re-propose a
folding day map, an Outlook-style day grid or bar, or moving the card
sheet's icons unless he names it.** What stayed from that afternoon: a tap
on a Plan card's photo opens the card; the board's hover trash is hidden on a
phone; photo dots cap at five, guarded by `PlacePhotoGallery.test.tsx`.

The lesson is in roam-ship §3b lens 9: a control is removable only if its
job has another door on the phone, and a component edit ships with a
rendering test. The Essential lens still stands for the stay screens, where
it worked.

## The Budget screen splits between two households (19 Sep 2026)

It is called **Budget** now, not Estimate — "estimate" reads as a guess and this
screen is the plan for the money. Only the user-facing strings changed; the route
is still `/trips/[tripId]/estimate` so existing links keep working. If you rename
the route later, redirect the old one.

**Every `EstimateLine` declares a `share` basis** — `person`, `shared` or `ours`.
It is a required field, so a tenth line cannot be added without classifying it,
which is deliberate. Current assignment: flights, groceries, restaurants,
excursions and tourist tax are `person`; accommodation and car hire are `shared`;
dog boarding and gifts are `ours`. Groceries and restaurants are modelled `× days`
and `× meals` rather than `× people`, so calling them per-person is a judgement —
it says the guests eat their headcount's worth. Say so if it is ever questioned.

**The invariant `split.us + split.guests === total` is the whole point** and is
tested over nine permutations in `src/lib/budget/model.test.ts`. Contingency and
points are apportioned by each household's share of the base, not evenly, which
is what keeps it exact. Two figures that do not add up to the number above them
are worse than no split at all — do not "simplify" this into even halves.

`guestPeople > 0` is the switch. There is no separate tick and `Estimate.split`
is `undefined` otherwise, so every solo journey renders the screen it always had.
`guestPeople` counts **within** `people` — a party of 7 with 2 guests means 5 of
your own — which is why the field's suffix reads "of 7".

A guard worth keeping: `splitTotals` forces the guests' percentage to zero when
`guestPeople` is zero. Without it a leftover 33% kept charging a household that
was not coming. The test caught it; it was not caught by reading the code.

**Archiving a card does not change `cards.status`.** It stays `in_itinerary`, so any query that
filters only on status still sees it. The Budget loader had this bug and kept charging for two
dropped days. If you write a query that sums or counts cards, filter `.not("archived","is",true)`
as well — and `archived` is null on older rows, so test for "not true", never `.eq(false)`.

## Who a journey was shared with (19 Sep 2026)

`trip_members` only records people who **joined** — `user_id` is NOT NULL, so someone emailed a link
who never signed in left no trace. That is why Brennan kept re-sending to the same people.

`trip_invites` (trip_id, email, invited_by, created_at, accepted_at, accepted_user_id) fills the gap.
Written by `/api/share/send-invite` **after** Resend accepts, never before — the list means "who I
emailed", not "who I typed". Unique on `(trip_id, lower(email))`, so re-sending touches one row.
Stamped `accepted_at` in the claim path on `/journey/[token]`, matched on email address.

**A link copied by hand is deliberately invisible.** Brennan's call: only sends from inside Roam are
tracked. If someone signs in with a different address than the one you wrote to, their invite stays
"Sent" — you cannot tell those apart, and a false "Joined" is worse than an unresolved row.

## Archiving a card does not change its status

`cards.archived = true` is the soft delete. It leaves `cards.status` at
`in_itinerary`, so **any read that filters on `status` alone will keep showing
cards the traveller has removed.** On 19 Sep 2026 Brennan deleted the Carrara
quarry day from Tuscany three times and it came back every time; the writes were
always correct, and the Agenda, Plan and Map queries simply never honoured them.

- Guard every display read with `.not("archived", "is", true)`.
- **Not `.eq("archived", false)`** — cards created before the column existed have
  `archived = null`, and PostgREST's `eq` drops nulls, which silently hides real
  cards instead.
- `src/lib/data/archivedReads.test.ts` enforces this: it asserts each display
  file has as many archived guards as it has `from("cards")` reads, and names the
  offending file when it fails. Add new display surfaces to its list.
- Still unguarded on purpose: the ~40 `from("cards")` calls in `src/app/api/*`,
  the assistant and the stays logic. Those are writes and id lookups, not display
  reads. If you make one of them render something, guard it.

**A place he saved and a place he scheduled are two different rows.** The save is
`status = 'interested'`, `ai_generated = false`, `day_id = null`; the scheduled
copy is `status = 'in_itinerary'`, `ai_generated = true`. Archiving the schedule
is meant to leave the save alone, so a pin correctly stays on the Map after the
card disappears from the Agenda. Do not "fix" that.

**Testing the Map in a driven Chrome tab:** a blank grey pane usually is not a
regression. `document.visibilityState` is `hidden` in a backgrounded tab, which
throttles rAF so Mapbox never paints, and `.mapboxgl-marker` count reads 0.
Check `canvas.mapboxgl-canvas` exists with a non-zero width first — if it does,
the component mounted and you are looking at throttling, not a broken map.

## The adoption audit fixes (23 Sep 2026)

- **The birthdays and school calendar are Brennan's alone** (the section itself, now "When to go", is everyone's since 23 Dec 2026). `lib/household.ts` → `isHouseholdOwner(userId)`. The family
  birthdays (`lib/yearView/familyDates.ts`) are imported ONLY by the server page and passed to
  `YearView` as a prop — a client component ships whatever it imports to every browser.
  `household.test.ts` fails if YearView value-imports them again. The date picker's school chips
  are owner-only too. When this becomes per-person, replace the one switch.
- **Revoke is not "everyone loses access".** It nulls the link; joined guests keep the journey
  (membership is access). Settings keeps showing them after a revoke so they can be removed.
  Copy lives in `lib/shareCopy.ts`.
- **Never `upsert(..., { onConflict: "trip_id,email" })` on `trip_invites`.** Its unique index is on
  `lower(email)`, which a column list can't name → 42P10 on every write, swallowed; the table was
  empty 19–23 Sep. The route now selects, then updates or inserts, and reads the error.
- **The shared page stays "super, super simple"** (Brennan, same day): day, start time, place,
  address, the card note. Meeting-point / bring / prep lines and end times were shipped and CUT the
  same day — do not re-add them; anything that matters goes in the card note. It keeps
  "Tonight: <hotel>" per day from
  hotel cards (`tonightByDay`: carried forward, none on the last day, trip accommodation only as a
  fallback), opens today (before the trip: day 1), shows empty days as free days, allows zoom, and
  unfurls with the journey's title and dates. A dead token → `InvitationUnavailable`.
- **No saved count on the day** ("· 12 saved" was shipped and cut: "what if you have 50?"). A number
  says a pile exists, not what is in it. The answer he is weighing is the Left to place list.
- **One verb: "Put on a day"** (pin, card sheet, save sheet). Don't reintroduce Add to day / Assign.
- **The journey menu is five rows for the owner**: Budget, Notes, Bookings, Where to stay,
  Share & settings (Ideas retired 26 Sep 2026). Guests: Notes, Bookings. `AppMenu.test.tsx` pins both lists.
- The Map has one search for owners (the place search); the header glyph stays for guests only.
- Render tests that load `@phosphor-icons/react` under jsdom hang for minutes — mock the icons.
- **Budget and Settings save as you go** (no Save button, 23 Sep 2026). A debounced effect
  (700 ms) writes after edits stop; the × / back path flushes what is pending first; an unmount
  cleanup sends anything still waiting when the overlay is closed from outside (Escape, swipe).
  Don't bring a Save button back — × used to discard every edit silently. Settings' day
  writes are now checked; a refused shortening puts the dates back. Tests:
  `EstimateClient.test.tsx`, `TripSettingsClient.test.tsx`.

## The phone has NO bottom bar; the Map has no day strip (24 Sep 2026)

- `BottomNav` is deleted. Inside a journey the phone has two screens, Agenda
  and Map. The door from Agenda to Map is the map-glyph disc top-right of the
  day map (`DayMap`, `mapHref`) — it REPLACED the ⤢. The full-screen day map is
  reached only by tapping a stacked pin; the disc collapses it while expanded;
  the door back is the Map's ‹ arrow. Rule for map chrome: right edge = discs
  and Mapbox marks (⤢, map, zoom, locate, ⓘ, wordmark); left edge = labelled
  chips (Filter). Glyph-only means disc, labelled means chip, and a control
  never crosses to the other edge. Nothing is pinned to the bottom of the
  viewport any more, so no `pb-20` allowances either. The Plan board is a
  desktop screen; `/plan` still resolves on a phone but has no door there.
- The Map has NO day strip. One shipped on 24 Sep 2026 (tap a day, its pins
  in ink, the rest faded) and Brennan had it removed the same day: "they're
  unnecessary and don't solve a problem." Do not re-propose a day filter on
  the Map unless he names it.
- Mapbox rewrites the marker WRAPPER's `style.opacity` on every move (its
  occlusion feature). Fade or tint the inner disc, never the wrapper.
- The two mockups behind this: v1 (map panel beside the board)
  https://claude.ai/artifact/DE5bmYwsecEX2JKED1yiDv and v2 (map as the board,
  routes with drive time) https://claude.ai/artifact/9AMo3rmPwd9toZbHG65d5h —
  both held; he chose the smallest change first.

## Phone Agenda, quieted (24 Sep 2026)
- No day name under the date on the phone header; that line is the weather. The desktop day
  header keeps the name (it has no weather line). `shownTitle` still feeds the desktop.
- No "1h free · add" rows on the phone (`GapRow` is `hidden md:flex`); the desktop keeps them
  as its add-at-this-time door. Adding on the phone is "Add a place" and the map.
- Header, date strip and day map are all pinned on the phone; the list scrolls under them.
  Checked live at 375px on 24 Sep 2026 — do not "fix" the map scrolling away, it doesn't.
- Mock this was built from: https://claude.ai/artifact/YEkKdrg5in6CxA1S46waju

## The desktop Plan is a week (24 Sep 2026, phase 1)
- `/plan` renders `PlanSwitch`: `WeekBoard` at md+, the old `PlanBoard` below md (only one is
  mounted; PlanBoard is 2,500 lines with its own effects). Days across, hours 7am–11pm down,
  48px an hour, every timed card a block; untimed cards in the Anytime lane above the grid.
- Geometry is `lib/week/layout.ts` (lanes for overlaps, 15-min snap, no-end = 45px dashed,
  30-min minimum on resize) and is tested against Rome's real times. Keep rules there.
- Drag sideways = day, up/down = time (duration kept), bottom edge = end time, drop in the
  lane = time removed, click = the card sheet. Every write is `queuedUpdate` on `cards`
  {day_id, start_time, end_time} with the app's one toast and Undo. Flights: the block reads
  through `cardTimes` (arrivals swap start/end) but a move writes raw `start_time`; leave
  flights where they are or fix that first.
- Phase 2 (24 Sep 2026): `WeekMap` sits to the right from lg (380px, 440px at xl), one
  Mapbox map with the Map tab's pins (filled = on a day, hollow = saved). The plan page also
  loads the saved pile (status interested, no day, has a place). Hover a block → its pin
  scales up (on the INNER disc; Mapbox rewrites the wrapper's opacity/transform); click a day
  header → the other days' pins fade to 0.22 and the header tints; click a pin → the Map
  tab's `MapPinPopup` with the same callbacks. "Put on a day" from a pin inserts a new
  scheduled card and leaves the saved one, exactly as on the Map tab. WeekMap iterates its
  Map with forEach: for-of over a Map fails the build (no downlevelIteration).
- Drags (24 Sep 2026): press a pin and move → `onPinDragStart` hands the card to the board's
  drag machinery as kind `fromMap` (the map parks `dragPan` until pointerup; no
  preventDefault or the pin's click dies). Drop on the grid = `scheduleCardOnDay` with an
  hour-long block (Anytime lane = no times); the saved pin stays; Undo deletes the new card.
  Drag a block over the map panel → `hot` tint; drop = `unscheduleCard` (Map tab's), Undo
  re-inserts the scheduled card and deletes the created saved one. The ghost lookups
  (`byId`, the untimed source) include the saved pile or a map card's ghost renders nothing.
- The disc top-left of the map (`onToggleWide`) widens the map to the page and folds the
  week away; a ResizeObserver calls `map.resize()` so the canvas follows its box.
- The Map tab is folded into Plan on desktop (25 Sep 2026): `DesktopMasthead` hides it for
  owners (guests keep it; they have no Plan). The week's map carries the search pill
  (`PlaceSearch positionClassName`), the add-a-place sheet through `lookupPlace` (shared with
  FullMapClient, which is now a thin wrapper around it) and the phone-style Filter pill. The
  widen disc sits top-right; the zoom stack moved to the bottom-right to free the top row.
- Seven days at a time (25 Sep 2026): `shown = days.slice(weekStart, +7)`; the drag maths
  and layout run over `shown`, the sheets and the map still get every day. Two arrows sit in
  the cell above the hours only when the journey has more than seven days. Mock (the
  rejected stepper row and mini month): https://claude.ai/artifact/RJPUY24bUs9CcWLn3ikaVc
- The seam drags (25 Sep 2026): `mapWidth` state, MAP_MIN 300, the week keeps COL_FLOOR
  120 a column; remembered in localStorage `roam.week.mapWidth`. A 10px grip, ink while held.
- Arranging (25 Sep 2026): `lib/week/arrange.ts` (tested) gives places times by rules —
  meals into slots (coffee 9, lunch 12:30, dinner 19:30, bar 20:45, second of a kind takes
  the next slot), sights in nearest-neighbour order from an anchor with walking time
  (80 m/min, 5–30), existing timed blocks as obstacles, 15-min snaps. Two doors: on the
  WIDE map a Select disc (box-drag or tap; pins ring, others fade; a tray of day chips), and
  a "…" on a day header's hover with "Arrange this day" (only timeless blocks get times).
  Anchor = the day's first timed place, else its first place, else the destination; a
  stay with a pin should go first when there is one. Undo reverses every write.
- A day header click also fits the map to that day (fitBounds, or a zoom for one pin) and
  the second click fits the journey back (25 Sep 2026).
- A chip with the name rides with the pointer while a pin heads for the week or a block
  heads for the map (`dragChip`); it hands over to the ghost block on the grid. Without it
  the drag was invisible between the two (Brennan, 25 Sep 2026).
- Blocks resize from both edges: the top edge is `resizedStart` (never within 30 min of
  the end, never before 7am).
- The masthead's Agenda / Plan is one segmented control with a measured sliding thumb, not
  two pills (25 Sep 2026).
- Filter's sub-type row (25 Sep 2026): once ONE category is chosen, that group's rows from
  `MapSidebar.GROUPS` (now exported) appear as pills with counts; `rowsOff` hides a row's
  sub-types. Rows with no pins are not shown.
- Plan first (25 Sep 2026): a click on an empty hour (the column itself or an hour line,
  `data-hourline`) opens a dashed draft block with "What's the plan?"; Enter creates a
  place-less card there (`scheduleCardOnDay placeId null, details.title`), an hour long, with
  Undo. A finished drag sets `justDraggedRef` so its click does not open a draft. The
  place is linked later from the card sheet's link-a-place.
- Where to stay on the Plan (25 Sep 2026): the desktop menu links to `/plan?stays=1`; WeekBoard
  opens `showStays` + wide, WeekMap mounts `WhereToStaySheet panel` over its map and draws
  the lettered candidate pins (`makePinElement`), framing once per set with 440px of right
  padding for the panel. The phone still goes to `/map?stays=1`.
- ONE scroller for the week (25 Sep 2026): the outer div scrolls both ways; the header +
  Anytime lane are a `sticky top-0` block, the hours gutter, Anytime label and arrows cell
  are `sticky left-0`. Two nested scrollers (sideways outside, down inside) broke both the
  sticky gutter (sticky only knows its nearest scrolling ancestor) and the header/column
  alignment (the inner scrollbar stole width from the columns, not the header). The pointer
  maths read `colsRef`'s rect, which moves with the scroll, so no scrollTop arithmetic.
- Filter sub-type pills follow the type pills' rule (tap = only that, again = all;
  `rowsOn`, null = all), never a strike-through.
- Blocks carry the pin's category colour on the left edge (`PIN_COLORS`) and the sub-type
  glyph before the name; notes stay grey-edged and glyphless.
- Card sheet: on a note card the ⋯ keeps `mr-10` clear of the ✕; the checklist renders
  BELOW the notes (was first), both 25 Sep 2026. The desktop masthead is sticky, and has
  no Search and no "?" (the map searches; the guide will return as short recordings).
- Drags snap to 30 minutes (`SNAP_MIN`); the card sheet still takes exact times.
  `select-none` sits on the grid scroller only — on the root it blocked the sheet's and
  the pin card's note editors (25 Sep 2026).
- Week day names: `days.theme` if set, else `autoDayTitle` from the cards. The header's
  "…" is two items, Rename this day (inline input; empty = back to automatic) and Arrange
  this day. "Show only on the map" went: the header click does it.
- Selecting pins (25 Sep 2026): the Select disc works at panel width too; Shift/Ctrl-click a
  pin selects without the disc (first one turns select mode on; Esc leaves). Dragging a
  selected pin carries the whole selection as one chip ("4 places", `fromMapMany`); a drop on
  a day column runs `putMany`, and the board bumps `selectionEpoch` so the map clears.
- The header "…" is three items: Rename this day, Give these times (timeless blocks
  only; named "Give these times" by the owner 7 Oct 2026, superseding 26 Sep's "Fill in
  missing times" — one name for the action everywhere, the phone link under the untimed
  group included), Rearrange the whole day (every block re-timed by the engine; confirmed cards stay as
  fixed points; anything that no longer fits goes anytime; Undo restores every time).
- A batch drop skips places already on that day (dedupe by place_id, and within the batch)
  and the toast says how many were already there. It happened: the same six places went on
  a Tuscany day twice, tray then drag, three seconds apart (25 Sep 2026).
- Bulk actions on the week: Shift/Ctrl-click blocks (`pickedBlocks`, ring-2 ink), a tray at
  the bottom of the week with Move to a day, Take off the day, Delete; Esc or ✕ clears;
  every action has Undo.
- `lib/week/dayPlan.ts` (tested) is the bridge from cards to the engine: `planExisting`
  (rest | all) and `planBatch` (dedupe, times keyed by picked id). The phone uses it; the
  desktop board still carries its own copy of the same logic.
- Phone pick-and-arrange (25 Sep 2026, mock https://claude.ai/artifact/YZAUNZQhqBBwpmWweLPeeV):
  long-press a pin (500ms, ≤8px drift, vibrate) enters pick mode; taps toggle; the rest
  fade; an empty-map tap or ✕ leaves. Both pin-creation paths in FullMapClient wire
  `attachLongPress` and the click guard. The pin card's day list ends with "Pick more pins
  first" (`onPickMore`). The tray above the Filter lists the days; a tap runs
  `putPickedOnDay` (planBatch → scheduleCardOnDay per card → registerNewCard) and then
  `router.push` to that day; Undo deletes the new cards.
- Agenda: long-press a day in `DayStrip` (`onDayLongPress`) → a phone menu: Rename this day
  (current day only; inline input under the strip → `commitDayTitle`), Give these
  times, Rearrange the whole day (`arrangeDayCards`: fetches that day's cards, planExisting,
  queuedUpdate each, local list patched when it is the open day, router.refresh, Undo).
- The phone Map's Filter has the same sub-type row (once one category is chosen), driving
  `activeSubTypes` — the set the desktop sidebar used — with the type pills' tap rule.
- The desktop AppMenu is the same 3-across tiles as the phone (25 Sep 2026). Mocks:
  https://claude.ai/artifact/Re8LgyCtx1jWw3PRZYMo7W, https://claude.ai/artifact/Mc6jFQTci62sEV4KbeHtCJ.
- Walkthrough is the sixth tile (13 Oct 2026, his yes to a mock): one tap resumes a walkthrough under way or paused (`resumable` on JourneyGuidanceContext), otherwise restarts it. Never a list row inside the tile grid — ChatGPT's "Continue walkthrough / Start again" rows doubled the menu and stranded Videos. Walkthrough hints carry "Step N of 3", and off the Map each step has its own words (`mapHint` in onboarding/progress.ts): Find places and Plan my trip exist only on the Map, and a shared fallback line made a resumed step 2 read as a restart.
- Per-screen walkthroughs (14 Oct 2026, his yes; merged with ChatGPT's lesson work the same day): Your day (phone), The week board (computer), Your map, A place's card, Budget, Where to stay, Bookings, Share & travellers, Notes, On the day (phone, while the journey is under way). Definitions, selectors, copy, list groups and doors live in `lib/onboarding/walkthroughs.ts`; a screen opts in with `useWalkthrough(id, { ready, used })` and points at controls by `data-walk="…"` (or an existing aria-label). Rules: first open starts it; never seen but `used` (budget saved, a stay search, an upload, a share, notes written) = marked done silently; skipped/done stay quiet. `ready` must wait for async data (Notes: initialNotes null = pending; Settings: share state) or a used feature reads as unused. One record in user_metadata `roam_walkthroughs_v1`, separate from the first journey's `roam_journey_guidance_v1`. The most recently registered READY screen wins (a sheet over its page; the day steps back while a card is open). Registrations go through `WalkthroughRegistry` at the top of the (app) layout, above AppOverlaysProvider — Budget, Notes and Settings render there, outside the guidance provider, and never registered until it moved. ⋯ → Walkthrough opens the Walkthroughs list (WalkthroughLibrary, a sheet — the tile stays one tile); picking one runs it here or opens its screen (route / overlay / a toast for Bookings and the card). "Show all again" is the list's footer and only there. The note is GuidanceBubble (shared with the first journey), portalled into an untransformed dialog so tapping it is not an outside tap. Phone traps found on the walk: gap rows are md-only (phone door is "Add a place"), Directions is a button, Settings' party is PartyPicker's "Change" row (TravellersSection is behind TRAVELLERS_ENABLED).
- The phone AppMenu is a 3-across grid of 64px tiles under the disc (25 Sep 2026), titles
  "Stay" and "Settings" there; desktop keeps rows. A bottom sheet was mocked and rejected:
  the trigger is top-right, so the menu opens where the thumb already is.
- Tailwind opacity trap: `bg-white/97` is not a step Tailwind generates, so the class did not
  exist and the phone AppMenu had no background over the Map until 24 Sep 2026. Use a real
  step (`/95`) or brackets (`/[0.97]`), and check the compiled CSS when something is see-through.

## One screen on desktop (26 Sep 2026)
- The owner's Agenda / Plan switch is gone from `DesktopMasthead`. The week is home: a day
  header on `WeekBoard` pushes `/trips/{id}/days/{dayId}` (the Agenda, with its own map fitted to
  the day) and a "‹ Week" pill in the masthead goes back. It replaced the header click that faded
  the other days' pins (`activeDayId` is still used by `tintDay` after drops). Guests keep
  `TripTabs` (Agenda / Map). The phone is untouched (masthead is `hidden md:flex`).
- "Tuscany ▾": the journey name is `TripSwitcher` — upcoming soonest first, then past, archived
  left out (`lib/tripSwitcher.ts`, tested on his real trips). A row goes to `/trips/{id}`.
- Bookings: the masthead row fires `roam:open-bookings`; every desktop screen must listen.
  `WeekBoard` did not, so the row did nothing on Plan. `lib/ui/bookingsListeners.test.ts` now
  asserts every screen in its SCREENS list listens — add a new desktop screen there.
- `houseRules.test.ts > every workflow's shell parses` fails on this Windows machine with and
  without these changes (bash -n on ci.yml); not caused here.

## Reverted: opening Roam straight into the next journey (26 Sep 2026)
- `49540a3` sent a signed-in desktop visit to `/` straight into the next journey. Reverted the
  same day: Brennan wants the Journeys page as the landing page — "it's perfectly fine the way it
  is. No notes." Do not re-propose skipping it. Also ruled: "Your year" stays folded by default
  ("too much information"). Switching journeys from inside one is the "Tuscany ▾" dropdown.

## Day ⇄ week on one screen (26 Sep 2026)
- A desktop day header no longer navigates: `WeekBoard` keeps `focusDayId`; that day's column
  widens (`lib/week/focus.ts`, tested — every track written out so `grid-template-columns`
  animates) and the rest become 34px strips of coloured bars. The header again, a strip, or Esc
  (not while typing) goes back; the week arrows clear it. `mapDayId` (focus, else a drop's tint)
  feeds `WeekMap.activeDayId`, so the map fits and fades to the focused day. `dayAtX` measures
  each `[data-daycol]` because columns are no longer equal. The wide day shows address · rating and
  a note's first sentence (`noteLine`).
- Journeys open on the week on a computer: `trips/page.tsx` leaves `openDayByTrip` empty unless
  `isPhone` (`lib/device.ts`), so cards link to `/trips/{id}`, which sends an OWNER on a computer to
  `/plan` and everyone else to the day. The phone is unchanged.

## The phone's door to any day (27 Sep 2026)
- The date in the phone Agenda header is a button with ▾: it opens `day/PhoneDayCalendar`, the
  journey's months dropping from under the header (measured, `data-day-header`). Two states and
  no key: dot = planned, pale tile = nothing on it. A → for travel days shipped and was cut the
  same day — he asked what it meant, and the stay layout already shows where you move. The weather line under the date keeps its own panel; opening one shuts
  the other. Before this the phone's only calendar was the "Day N of M" chip on the phone Plan
  board, which a phone cannot reach.
- With 2+ stays it is laid out BY STAY, not by month (step 2, same day): a bar of the whole
  journey to scale (tap = scroll to that stay, sienna tick = the open day), then each stay's
  days under its town. `lib/week/journeyStays.ts`, tested on every live journey's hotel
  cards: runs of the same `tonightByDay` hotel; the last day and days before the first
  check-in join their neighbour; two stays in a row in one town are named by hotel (Rome,
  not "Roma · Roma"); one hotel or none → null → the plain months. Only `in_itinerary`
  hotel cards count — a saved idea can hold a day_id. The stays come from the page's
  `hotelCards`, so the layout is right on the first frame. Mock:
  https://claude.ai/artifact/9waoTGRDYveVmi5Kj51HgA. Not done: town names on the date
  strip, and the desktop calendar still goes by month.
- Both calendars' mark reads are in `archivedReads.test.ts`; the desktop one had no archived
  guard until this change.

## Plan my trip (28–29 Sep 2026)
- A chip beside Filter (the week's map at lg+, the phone Map) opens `PlanMyTripSheet`: the saved
  places not on any day become the PLAN — ordinary scheduled cards, no draft stage, nothing to
  confirm (29 Sep 2026, Brennan chose this over Keep/Clear per day and over Keep all). Each card
  carries `ai_generated` and `details.plan = { day, start }` (where it was put). Undo: the week's
  tray right after ("Planned N places · Where to stay · Undo") and the toast. Later: the sheet's
  "Remove what Plan my trip added" deletes only cards still where it put them (`untouchedPlan`);
  anything moved or re-timed stays. Guests see the plan like any other card. Nothing already on a
  day is touched. `lib/ui/draftGuests.test.ts` keeps the draft stage gone.
- The engine is `lib/plan`, all rules, all tested on his real pins (`fixtures/trips.json`):
  `dayGroups` (places → day-sized groups; a region = a BASE, the same `REGION_KM` 100 km as
  `lib/stays/brief`), `draftTrip` (groups → days: shortest loop home via `roundTrip`, first and
  last days half, travel day half, never a closed weekday, fewest-open-days first, spare days
  spread), `retime` (real lengths — whole day ~7 h, half 2.5 h, shop 1 h — and opening hours;
  what cannot fit its hours is left untimed), `draftRows` (composes them; `hasChildren` from
  ages, then birthdates, then party ≥ 3).
- **No place names in rules.** Brennan, 29 Sep: "we can't just make these one-offs." Types from
  Google first (`types:details->types` is selected on the plan and map pages), then general words
  only; theme-park chains are the one list allowed. Japan/Rome/Costa Rica/Australia are TEST
  CASES, never special cases.
- Where to stay agrees: a region with a planned day is a base whatever its size, and when every
  base's places sit on days in order, its nights run from its first planned day to the next
  base's (`byPlan`, after check-in dates). The draft tray and the day's bar link to it.
- The saved pile on the week loads saved cards whatever `day_id` they carry (31 of Japan's hold a
  stale day one); they read as dayless.
- Bars (his call, 29 Sep): with children on the trip a bar is a late evening, from 9 pm (`LATE_BAR`), one a day; without, the usual evening slot. Google types were backfilled for his 183 older places the same day (merged into `details.types`); new saves already store them.
- The phone day map no longer expands (29 Sep 2026): a tap on stacked pins zooms the small map;
  the Map screen is the full-screen map. DayMap still supports `expanded` for other hosts.
- The phone day stays a LIST (29 Sep 2026). An Outlook-style hours view, a List/Hours toggle and
  "2 h free" gap lines were mocked (https://claude.ai/artifact/ScNmgyHjoptUFd3qvMbDuN) and
  declined: "no need to change". Do not re-propose unless he names it.

## Find (29 Sep 2026)
- **The Find button and FindSheet are gone (23 Dec 2026): see "The map's one search" at the end.** What follows is still true of /api/find itself, which answers "things to do" and events typed into the search, and Plan my trip.
- A "Find" chip beside Filter (week's map at lg+, phone Map; owners only) opens `FindSheet`:
  places for what a BASE is short of, so nobody has to go to Instagram, Reddit or TikTok.
- Categories are Roam's own sub-types, never new slices (his call: "our database is pretty
  MECE"): `FIND_CATEGORIES` in `lib/find/gaps.ts` is EXACTLY the map Filter's food and activity
  rows (MapSidebar `GROUPS`), labelled by `subTypeLabel` (Tour, Race, Beach, Camp...); a test
  fails if they drift. No Shopping: the app has none (bookshops are Explore). NO targets: "7 of 14" was a guess he questioned
  ("how are you getting the numbers"), and Tamarindo has ~8 restaurants worth listing while a
  family with a kitchen eats in. Chips show no number at all ("Explore · 7" read as a recommendation). Do not re-add
  targets; Plan my trip is what says a day is thin.
- Find's chips are TWO levels like the Filter: an Activity | Food switch (the Where-to-stay switch
  style), then that group's kinds. Bases and kinds WRAP, never scroll: a hidden-scrollbar row cut
  Kagoshima and Dessert off at the edge and could not be scrolled (his note, 29 Sep 2026).
- A tap on a result opens `FindPlace` in the sheet (his words: "if you click on any of them, it
  doesn't open"): photos, rating, the traveller's reason and page, the journey's days it is shut
  (`closedOnTrip`), Google Maps and website, hours, and Save. Details and photos load on open only.
- Bases come from `findBases` (the same regions as Plan my trip and Where to stay). An empty map
  searches the destination as one base, so it works for a new journey; with no destination
  coordinates the sheet says to set one in Settings.
- `api/find`: Claude + web search reads Reddit and blogs (travellers' picks, each with a reason
  and its source link), every name checked on Google near the base (a name Google cannot place
  never shows); in parallel Google textsearch. `lib/find/merge` puts travellers first, drops
  what is already on the journey and anything over 60 km out. Quota `find: 40` a day.
- The Rome test (29 Sep 2026: an empty Rome built only with Find + Plan my trip, set beside his
  real Rome) set these rules: the Explore prompt asks for the must-sees first, then the ones first-timers skip
  (no Vatican or Pantheon came back when it asked for "not the obvious"); `fitsCategory` keeps
  a bakery out of Explore by Google types; and the sheet asks `mode: "google"` and
  `mode: "travellers"` separately, showing Google's in about a second. Both halves are cached
  30 days in `public.find_cache` (service role only, shared by everyone, keyed by
  `cacheKey`: rounded base, category, question, kids or not); only misses count to quota.
- Rome test 2 (same day) added: `NOT_A_PLACE` types (a traveller's "Colosseo" came back as the
  metro station); `samePlace` merges a traveller's pick into Google's listing of the same place
  (close by + a shared name stem: Colosseo/Colosseum, Pantheon/its piazza) and, strict (same name,
  500 m), keeps what is already on the journey from coming back under another listing; the list
  shows up to 12 (`MAX_SHOWN`) so two sights a day is reachable without typing.
- Plan my trip spreads a light trip (`spreadGroups` in draftRows): when full days leave more
  free days than one rest day a week, places are regrouped lighter (`loadCap` 0.75, then 0.5)
  while they still fit. Rome's eight sights were three packed days and four empty ones.
- When no area fits the journey whole, Plan my trip ticks the biggest and plans it as far as the
  days go (New York test: one city, 13 places, 3 free days; nothing was ticked and nothing written).
- `bulkImport` is 300 a day: Find saves one place per tap, and one tester hit 100 in an afternoon.
- New York / Costa Rica tests (29 Sep 2026): Explore never takes a `travel_agency` (tour
  companies are Guided) or a shop that is not also a sight (Shopping). A museum-like place with
  no hours on file keeps daytime hours in Plan my trip (`assumedWindow` in lib/plan/retime): the
  Museum of Natural History, reused from his real New York with no hours, was planned at 7:30 pm.
- Result thumbnails: the route resolves Google's photo for what the list could show and keeps the
  URL in `find_cache` (paid once a month per place, not per open); the tile shows if it fails.
- Speed: on open (and on a new base) the sheet fetches every category's Google half and the
  travellers' half for Explore/Restaurant/Coffee/Dessert/Bar (`WARM_TRAVELLERS`), so tapping
  across the chips never waits. Only cache misses count to quota.
- Save = bulk-import one place with the category's type + an `interested` card carrying
  `details.find {why, source}`. Plan my trip then fits it into a day.

## Map pins keep one stacking order (29 Sep 2026)
- Mapbox's `Marker.addTo` appends a returning pin to the end of the canvas container (on top) and
  does nothing for one already shown, so the stacking followed whatever was toggled last: Food
  off and on laid food over activities, and a place's pale saved pin could cover its planned one
  (Brennan: "it kind of puts the icons behind it"). `lib/map/pinStack` `restack(stackOrder(...))`
  runs after every filter change, pin add and the first build on the full Map, and after the
  week's map follows its cards: saved under planned, otherwise card order. `pinStack.test.ts`
  reads both map files and fails if either stops restacking.
- Find's thumbnails are resolved for every kept result (Rome's Explore showed photos on 5 of 12
  when only the top 12 were done: a journey with many places saved sees further down the list).

## Find and Plan my trip: fixes from the three test trips (29 Sep 2026, evening)
- Coffee and dessert near the day (`lib/find/near`): with sights saved at a base, the sheet sends
  up to 4 cluster centres (`nearCentres`) and the sights' names; Google uses Nearby Search around
  each (1.2 km), travellers are told the sights, and everything beyond a walk is dropped
  (`withinWalk`). An empty base still searches the city. New York's cafés were in Brooklyn/Queens.
- Events, Races, Camps are DATED (`DATED` in lib/find/ask): no Google (it can only name venues,
  his point: "it's just bringing up venues"), and the travellers' search asks what is on in the
  city between the journey's start and end dates; "why" starts with the date. Cache key has the dates.
- Plan my trip: with children, no walkable bonus (three places a day, load 1) — Tamarindo came
  out at four sights and four meals. Tour companies (`travel_agency`) never shape a day: they go
  on the lightest planned day of their region, untimed (`Grouping.tours`), not as a 2.5-hour stop
  at their office (Rome: Carpe Diem Tours, Crown Tours).

## Speed and links (29 Sep 2026, late)
- Maps are flat and fog-free (`projection: "mercator"`, `setFog(null)` on style.load) in the full Map,
  the week's map and the day map: Mapbox 3 draws streets-v12 as a globe with fog, and every HTML
  pin then re-checks its fog opacity as the map moves ("zoom is choppy"). `lib/map/mapSetup.test.ts`
  reads all three. Pins are still HTML markers; a WebGL symbol layer is the next step if it still drags.
- Find and Plan my trip sheets load with `next/dynamic` when first opened, not with the page.
- Journey links go where they open in one step (`lib/tripHref`): an owner on a computer straight
  to /plan; a phone or a guest to the day. The card used to hit the front door or the day, whose
  day-shaped loading screen flashed before the week ("takes me to the old day view for a second").
- Find's place view has ‹ › arrows on its photos: with a mouse the strip could not be moved.
- Plan my trip writes each new card's note in his house format (`lib/plan/notes`): `**Intent**`
  one sentence, then `**Know before you go**` bullets, plus that day's hours from the place's saved
  hours (`dayHoursLine`). `api/plan/notes` runs after the insert, in the background: one Claude call
  for the places not yet written, cached per place (and kids/adults) in `find_cache` under
  `note|<google id>|…`, never overwriting a card that has notes. His request: "for each card you
  need an overview and a know before you go written". Quota `planNotes` 30/day.
- ...and for any card that lands on a day, however it got there (`hooks/useCardNotes`, in WeekBoard,
  PlanBoard and DayViewClient; never for a guest): cards created since `NOTES_FROM` (29 Sep 2026)
  with a place, not logistics, and no notes. Older cards are never written into (he builds some
  journeys by hand). One module-wide `asked` set so screens and Plan my trip never ask twice; the
  answer is broadcast as a `roam:notes` event and each screen folds it into its own state.

## Plan my trip ends and starts at the airport (30 Sep 2026)

- Tuscany's last day had "10:00 Pisa International Airport" saved as an ordinary `transit` stop, and
  Plan my trip put Florence after it. `lib/plan/airports`: an airport is a flight card, anything
  Google types `airport`, or anything named one (airport/aeroporto/aéroport/aeropuerto/flughafen…).
- First and last days only: the last day's plans end 1 h before an airport stop, 3 h before a
  flight; the first day's start 1 h 30 after landing (the later of start/end — journeys store the
  landing in either). Middle-of-trip flights stay ordinary fixed blocks.
- `draftDays`: a departure by noon or a landing after 15:00 leaves the day with nothing to plan;
  otherwise at most half a day. `buildDraft`: what does not fit inside the bounds stays saved
  (counted in "some stay saved"), never untimed after the flight.
- Map zoom, same day ("still zoomed in a bit too close"): picking a day on the week map stops at
  zoom 12 (`DAY_ZOOM`, guarded in lib/ui/pageLoad.test), the phone day map's fit at 14.

## Plan my trip keeps a pace (30 Sep 2026)

- `lib/plan/pace`, his rules: arrival day you rest, day 2 near home, day trips from day 3, breaks —
  and a weekend breaks them all ("that's the purpose of the trip"). By length:
  up to 4 days, no rules and the farthest group (> 5 km from home) goes first — New York got the
  Natural History Museum back; 5–7 days, day 1 half and near home, day 2 near home (≤ 25 km);
  8+ days, day 1 settles in (only a dinner ≤ 3 km from home rated ≥ 4.4, 6:30, two hours — "isn't
  a big deal ... especially if it's close and really good"), day 2 near home.
- Breaks are a run limit, not fixed days: never more than 4 busy days in a row with kids, 5
  without; any day with nothing on it resets the count. Fixed break days (tried first) gave Costa
  Rica three empty days in the middle; the run limit gives his real shape (busy 2–5, day 6 off).
  `breaksNeeded` comes off the free days before regions are ticked and places grouped.
- placeGroups now waits for ANY later open day, not just tomorrow, before dropping a place that
  is closed today, and counts dropped places when choosing how many spare rest days to keep.
- Testing a planner rule: run the old and new planner over live journeys (NY, Costa Rica) as
  empty trips with only logistics scheduled, and set both beside what he actually did.
- Bars with kids at 9 pm are his rule (29 Sep), not a bug — don't "fix" them.

## A pin dragged onto the week takes its kind's length (30 Sep 2026)

- `durationFor(type, subType, startMin)`: dinner (from 5 pm) 2 h, lunch 75 min, coffee 30, tour
  90 — his numbers. WeekBoard `putFromMap` used a flat hour; arrange's dinner slot now takes 2 h.
- ...and a whole-day place (theme park, zoo, national park, island — `placeShare` in
  lib/plan/dayGroups, the same test Plan my trip uses) takes 7 hours on any drop, single or many
  (ArrangeItem.share, set in lib/week/dayPlan toItem). His catch: "I don't think it accounts for
  all day activities".
- Live-drag testing with Chrome MCP `left_click_drag`: the tool does not send a final pointermove at
  the drop point, and WeekBoard drops where the last move was — so a test card lands a day or two
  off (Sun → Tue). That is the tool, not the app; check the card's times, not its day.

## Getting there: a travel card before each day trip (30 Sep 2026)

- His ask: a logistics card "on how to get to those places, knowing where the home base is" that
  "optimize[s] the best way to get there and provide[s] details on how to do it". After Plan my
  trip inserts, the sheet POSTs the new ids to `api/plan/getting-there` (quota `gettingThere` 30).
- `lib/plan/gettingThere`: a day trip is the day's first planned place > 25 km (NEAR_KM) from that
  night's stay; one note card per day (place_id null, `details.getting_there`, `details.plan` so
  Undo and "Remove what Plan my trip added" take it), timed leave → arrive, `source_url` = Google
  Maps directions in the chosen mode (the card sheet labels it "Directions").
- Best way: Google Directions driving + transit (legacy API, same key as Places; cached a month in
  find_cache "route|"). Transit is asked for the same weekday/hour this coming week (no timetables
  two years out), hour shifted by longitude. Parking +15 min, changes +10 (kids) / +5. With no
  rental saved on the journey (`hasCar`), driving must beat transit by a third — Rome→Tivoli is
  46 min by car, 69 by metro+bus, and a family in Rome has no car.
- Google has NO transit data for Japan or rural Costa Rica (ZERO_RESULTS): the card says so and
  points at Google Maps' own transit view. Leaving before 8 am moves that day's planned cards later.

## A lazy screen after a deploy reloads instead of crashing (30 Sep 2026)

- Brennan pressed Plan my trip on a page loaded before a deploy: "Application error". The sheet is
  `next/dynamic` and its chunk belonged to the old build (ChunkLoadError, 404). Every `dynamic(` in
  the app now goes through `reloadOnStale` (lib/chunkReload): a missing chunk reloads the page once
  (never twice inside a minute). `chunkReload.test` fails if a new `dynamic(` skips it.
- Frequent pushes make this likelier; a reload also fixes it by hand.
- **Journey notes load when opened (5 Oct 2026).** @dnd-kit reached every (app) route at first
  load through `JourneyNotesSheet`, imported statically by `AppOverlays` (in the layout) and
  `DayViewClient` — not through CardTimeline, which has no drag. Both now `dynamic()` it;
  `AppOverlays` preloads the chunk on idle so it is cached for offline. Day page 299 -> 277 kB.
  `day/lazySheets.test.ts` walks the static import graph from the layout and the day page and
  names the chain if dnd-kit comes back; `overlays/JourneyNotesLazy.test.tsx` drags a note.
- Same push: a card dragged out of Anytime onto a time gets its kind's length (durationFor, whole-day
  places the day), like a map drop — it used to land with no end.

## Events reach a day trip away, special ones first (30 Sep 2026)

- His ask: Tuscany's Events should pick up "that barrel rolling festival" (Bravio delle Botti,
  Montepulciano, last Sunday of August, ~130 km from the villa near Lucca) — "events should find really
  cool stuff like that". Two blockers: the prompt searched only the base town, and mergeFind dropped
  anything over FAR_KM (60). Events now search within ~2 h' drive, lead with palios, historic races,
  sagre, processions, re-enactments; keep results to EVENT_FAR_KM (170); 5 web searches, not 3. An event
  or race may sit in a square or a town: Google types Piazza Grande as "route", which fitsCategory
  dropped for every kind — the first live run came back empty. Cache
  key gained "|region" so old event answers are not served.

## Card notes in batches of six (30 Sep 2026)

- Japan's 23 planned cards never got notes: first the Anthropic credit was out, and every page load
  still asked, failed and counted (43 of a 30 allowance → 429s); then, with credit, one Claude call
  for 23 places ran past Vercel's 60 s and wrote nothing. Now six places a call, all in parallel
  (`batchesOf`, `NOTES_BATCH` in lib/plan/notes), and `planNotes` is 100 a day.
- A trip a year out has no published programme: yearly events on those dates count, and "why"
  starts "Usually". Find logs what the travellers' search named ("[find] travellers").

## Notes at once on a drop (30 Sep 2026)

- "Can it be almost instantaneous": useCardNotes asks at once (was 1.5 s), and the week board warms
  the journey's saved places once per page load (`warmNotes`, api/plan/notes `warm: true`): notes
  go into the shared cache only, never into the saved cards, so a drop is a cache hit.
- Museums and galleries (`isMuseum` in lib/plan/dayGroups: Google museum/art_gallery or the name) take
  3 h on drops and in Plan my trip (was 90 min / 2 h 30): "closer to like 3 hours".
- Find's travellers call: max_tokens 1500 -> 4000 (five searches left no room; Tuscany events came back
  empty), and an empty answer logs stop_reason and the tail of Claude's text.
- Find, card notes and Getting there run up to 180 s (maxDuration): five web searches plus the answer
  ran past 60 s on Tuscany's events (504).
- Event results must fall on the trip's dates (`onTripDates`, lib/find/ask): the search returned the
  Luminara (13 Sep) for a trip ending 4 Sep. First good run: Bravio delle Botti, "Usually Sun 29 Aug".
- Event dates in the trip's own year: the prompt carries the trip's calendar (`tripCalendar`), and
  `fixWeekdays` corrects "Sun 13 Apr" on a 2028 trip (a rule like "2nd Sun of Apr" gives the real date;
  otherwise the weekday is fixed). With children, events the search marks kids:false are dropped and the
  prompt says no adult-themed festivals (Kanamara Matsuri came back for Japan). Cache key "region2".
- Find treats a party of 3+ with no ages saved as having children (as hasChildren does): Japan has no
  ages, so the adult-themed filter never ran and Kanamara Matsuri stayed.
- Find's travellers answer: max_tokens 8000, and a reply cut off mid-list keeps every place that came
  through whole (parseTravellers) — Tokyo's events stopped at max_tokens with 4000 and returned nothing.

## Who is travelling: adults, kids with ages, seniors (30 Sep 2026)

- His ask: "put in kids, their ages, and if people are seniors". The app only had a head count; party_ages
  existed but no screen set it (imports did). `PartyPicker` (New journey + Trip settings) writes
  party_size + party_ages via lib/party (`partyFrom` / `agesFrom`): real ages kept, new adults 40, seniors
  70; kid = under 18, senior = 65+. Plan my trip plans gently for seniors as for young kids; Find tells the
  search "over 65: easy access". Names/birthdays (TravellersSection) stay hidden: a family profile is later.
- Travellers is one line ("2 adults · 3 kids (10, 8, 5)") until tapped — his "is this the best design"; a
  saved family profile was rejected ("won't work for all users"). New journeys start from the last journey's
  party aged to the new dates (`ageForward`).

## Find searched ahead (30 Sep 2026)

- His ask: "make find places faster". Measured: Google half ~1.4 s, travellers' half 28–35 s (events 60–90 s).
  Opening a journey (week map, phone map; not guests, not past trips) now runs every category, both halves,
  for its first two bases in the background, three at a time, once a day per browser (`useWarmFind`, lib/find/
  request `findRequest` shared with the sheet so the cache keys match). He agreed ~50¢ an area a month.
  `find` quota 40 -> 150 (cache hits don't count). Kept Sonnet: Haiku would weaken the travellers' picks.

## Find's recommendations audit (30 Sep 2026)

- His ask: go through every recommendation for Tuscany and Japan; "beaches under Tuscany: weird stuff".
- Tuscany's base was "Florence" at the pins' middle (most pins are in Florence), so Google's half was
  Florence's bars, spas and sights for a villa near Lucca. findBases now uses a stay with nights in the
  region (most nights; STAY_KM 100) as the base and its town as the label. Saved-only hotels don't count.
- Google's beaches must be beaches (`isBeach`: name in his languages or natural_feature) — a racecourse,
  a store, a gym, Santa Croce came back. Google's tours must be tours (`isTour`; never a company listing)
  — Shimane had a TV station, a university, a consultancy. The travellers' halves were fine.
- Travellers' picks misfiled (Tuscany Tours: walls, towers, a trattoria, a bike shop; Camps: a voucher scheme,
  a church; Wellness: an adventure park): the prompt said only the category's name. TRAVELLER_WORDS now says
  what each category is and isn't; camps must be named camps; events put the region's best-known first, even
  2 h away (the Bravio dropped out once Lucca's own festivals filled the list). Cache key carries
  FIND_PROMPT_V ("travellersv2") — bump it whenever the prompt changes, or old answers are served for 30 days.
- Audit round 2: cinemas never a place outside Events (Terme Excelsior matched the Excelsior multiplex);
  food not inside a theme park (Osaka desserts were Universal Studios stands); races are ones you enter
  (Osaka gave a horse race); month-only dates must fall in the trip's months (Tokyo "usually mid-June").
  Month words are whole and capitalised — "market" read as March, "may" as May. FIND_PROMPT_V v3.
- Weekday ranges ("Mon 2 – Wed 12 Apr") are corrected too, and dated answers are corrected as served, so
  cached ones are right without asking again. Audit verdict after three rounds: Tuscany and Japan read well.

## Events on set days stay on them (1 Oct 2026)

- His ask: dragging the Bravio (one Sunday) onto another day must not plan it there. lib/plan/eventDays reads
  Find's saved date line (details.find.why) against the trip: `eventDates` (singles, pairs, ranges; null when
  unknown or every day), `dayForCard` (its own day, the nearest of several). Every door uses it: the week's drop,
  move and multi-drop, the pin's Put on a day, the phone's pick-and-place; the toast says "X is on Sun 29 Aug,
  so it's there". Plan my trip puts dated events on their day untimed (`datedEvents`), out of the day groups.
  The pin popup now copies details to the scheduled card, as the week's drop does, so a later move still knows.
- The "is on … so it's there" toast now explains: "X only happens on Sun 29 Aug, so I moved it there" (several
  dates: which one it went to) — his ask. `dayForCard` returns the dates for it.
- An event carries its own name (1 Oct 2026): the Bravio was first in Tuscany's events but titled "Comune di
  Montepulciano" (its venue) and he missed it. The events prompt asks for "event" (its name) beside "name" (the
  venue Google can place); FindResult.title; the sheet shows the event, "At {venue}" under it; Save renames a
  NEW place after the event so its pin and card say Bravio (an existing place keeps its name). FIND_PROMPT_V v4.

## Claude spending, capped (1 Oct 2026)

- One morning cost him $20 (mostly my test re-runs of every Find category, three times, plus useWarmFind's 22
  paid searches per trip opened). "This isn't sustainable." Now: lib/api/spend adds each Find/notes call's cost
  (from res.usage: Sonnet $3/$15 per M, 1¢ a web search) to find_cache "spend|YYYY-MM-DD"; over DAILY_CAP_CENTS
  (300) Find's travellers' half returns 503 "paused until tomorrow" and notes pause; Google's half keeps working.
  Each call logs "[spend] …¢". Web searches 2 (events 3), was 3/5. CACHE_DAYS 90. Warm-up: 4 categories
  (WARM_CATEGORIES), main base only. NEVER test by re-running whole trips — one category, and read the cache.

## Events: the area's yearly list, asked once (1 Oct 2026)

- He wanted events without paying Claude per search. No free source lists yearly events (Wikidata: 28 Tuscan,
  mostly undated, no Bravio); SerpAPI's free plan has no Google Events. So lib/find/yearly: Claude is asked ONCE
  per ~10 km area for the year's recurring events with date rules (month/day or weekday+nth, days), kept for good
  in find_cache "yearly|v1|lat|lng" (no expiry). Every trip there is answered free: `yearlyForTrip` gives the
  dates for that year as "Usually Sun 29 Aug: …" so eventDays/drop rules read it. Events have a "see what's on"
  link to Google's own listings (`whatsOnUrl`) for one-off concerts — free, no API. Races and camps still ask per trip.

## Hotel stays: one card, check-in to check-out (1 Oct 2026)

- Sandra (tester) put her hotel on four days one at a time; Brennan wanted a stay to read like an Outlook all-day
  event. `lib/stays/stayRuns` is the ONE reader of which nights a hotel covers. Stays are stored four ways and it
  reads all: details.check_out / check_out_date (ISO) / end_date (Rome's is a year off, mended) on the check-in
  card; a later card of the same hotel ("Check out of the villa", Hocking's lodge 3 days later) = check-out day;
  the same hotel on consecutive days (Sandra) = check out the morning after the last; else the next hotel's
  check-in, else trip end. Only booked cards count (Japan's 3 "interested" ryokans on day 1 are not stays).
- Desktop week: the Anytime lane is GONE (his call: "the anytime row is where you should put the hotel row").
  A "Staying" band across the nights shipped and was DROPPED the same day (he: "maybe just check-in and
  check-out" — on a one-base trip it repeats itself). A hotel is two blocks, labelled "Check in · X" /
  "Check out · X" (blockTitle). Don't re-propose the band. Untimed cards sit dashed in their own day's
  header, and the header row is the drop target for "no time" (laneRef/overLane).
- Phone day: nothing added on screen (he: "I don't want to crowd the screen"; the day map already shows the
  hotel pin each night). DayViewClient's hotel pin now comes from stayOn, so it stops at check-out.
- Saving a hotel onto a day (AddToTripSheet) asks Check in + Check out, writes details.check_out, puts the
  check-in at 15:00 and creates a "Check out of X" card at 11:00 on the day you leave (his hand-made pattern); the hotel
  sheet (HotelDetail) has a "Check-out day" date field. Next batch, agreed: distance in Find + in a stop's sheet
  (never as lines between phone rows).
- Find distance (1 Oct 2026, lib/find/distance): each result says how far it is from the base's hotel
  (FindBase.stayName), else from the base's middle; in the list's grey line and in the opened place.
  Straight-line, free: <=1.5 km as minutes on foot, further as km. His ruling: distance shows in Find's list
  (deciding), NOT on the day's rows (already decided; the map shows it). A stop's sheet is optional, not built.
- Booking uploads (1 Oct 2026, lib/confirmations/toCards): the reader now returns airline, flight_number,
  origin_airport, arriving_at, seat (the fields FlightArrivalDetail shows) and a hotel's check_out_date/time.
  ConfirmationPreviewSheet looks each booking's place up (autocomplete → bulk-import, as Find saves), so the
  card has a pin/photos and a hotel counts in stayRuns; a failed lookup leaves the old note card. A hotel gets
  a Check out select (prefilled) and a "Check out of X" card at the booking's time (11:00 if none).
- One booking reader (1 Oct 2026, lib/confirmations/prompt): Bookings' upload AND a flight/hotel card's attachment
  use CONFIRMATION_PROMPT — one object per booking, so a package (flight out + home, hotel, car) is separate items.
  The old attachment prompt returned flat keys Apply never mapped (no flight number; an Expedia package put the
  hotel's address on the flight). Booking attachments store parsed_data = { bookings: [...] }; other card types keep
  the open prompt. Apply (AttachmentsPanel) fills the card from its own booking (lib/confirmations/match), adds its
  closing event (hotel check-out / car drop-off, toCards.closingEvent) on that day, and opens ConfirmationPreviewSheet
  headed "We also found these in your confirmation" for the rest. Rental cars = logistics/transit, "Pick up rental car"
  + "Return the rental car". resolvePlace lives in lib/confirmations for both sheets.
- Find's typed search (1 Oct 2026): the box reads "Search for something specific, e.g. 'gelato in Pisa'" (he
  didn't know "Or ask" took a place). A search that names a place (lib/find/ask namedPlace: "... in/near/around X")
  is searched THERE: Google gets the text as typed (not "+ in Lucca"), bias radius 50 km, reach EVENT_FAR_KM; the
  travellers' prompt drops the base. A typed search skips the chip's category filter and saves as Google's type
  (inferTypeOrSight). FIND_PROMPT_V not bumped on purpose: only named asks changed, and a bump re-pays every cache.
  His ruling: no area chips or distance slider for one-base trips like Tuscany — "an edge case"; anchor on the villa.
- Ticketmaster (1 Oct 2026, lib/find/ticketmaster): TICKETMASTER_API_KEY is in Vercel (Prod/Preview/Dev; he pasted it —
  never handle keys). It is Event's Google half in /api/find: Discovery API, 80 km around the base, the trip's dates,
  one per show, never cached (listings change; free 5,000/day). Results are dated "Sun 14 Mar: Rock, 8:00 PM.",
  link "Ticketmaster" to buy (FindSheet shows any result's source link now), placeId "tm:<id>" — Save looks the venue
  up via autocomplete and names the pin after the show. Thin in Italy (TicketOne). Trap: reloading his Vercel tab
  to "check" wiped his unsaved paste — never touch a tab he is typing in.
- Plan my trip on a full trip (1 Oct 2026): when preview.free < 0.5 the sheet opens with "Every day is planned. To plan
  more, take some places off a day and they go back to your saved places. Then run Plan my trip again." — no region
  list, no Plan button; "Remove what Plan my trip added" stays. (Was a toast after pressing Plan.) His call: no
  arrival/hotel-to-hotel travel cards — uploaded bookings already put the landing and the check-in on the day.
- Claude cost (1 Oct 2026, his call "do 1 and 3"): trip notes and both booking readers run on Haiku 4.5
  (claude-haiku-4-5-20251001); Find's travellers' picks, yearly events, entry check and prices stay Sonnet; the
  assistant is Opus. EVERY Claude route now checks overBudget and calls addSpend(…, res.model) — bookings,
  attachments, entry check, prices, share suggest and the assistant ran uncapped before. lib/api/spend prices by
  model (Haiku 1/5, Sonnet 3/15, Opus 5/25 $ per M). Not done (his "later"): area-level travellers' cache, paid tier.
- Ticketmaster shows have no Google rating: mergeFind keeps "tm:" results without wellRated and dedupes them by
  title, not venue (all 12 Santa Barbara shows were dropped as unrated).
- Settings rows (1 Oct 2026, mocked and approved): BOOKINGS (components/trip/BookingsSection, lib/bookings/summary) —
  empty: "No flight or hotel yet · Upload a confirmation and Roam puts them on your days" + Upload (Bookings' reader,
  ConfirmationPreviewSheet); booked: one line per kind — Flight(s) by date+city (≤2) or "N, range"; Hotel(s) by name
  and nights (≤2, via stayRuns) or "N: towns"; Car. Tapping a booked row opens DocumentsSheet. No "Upload another"
  link (one door). ENTRY row reads "Travel requirements" with a pill: "✓ None pending" / "Action required · N" /
  "Not checked yet". His rulings: no multi-stop switch (hotels show it); nothing about hotels at trip creation.
- Ticketmaster shows are kept by their local date within the trip (the UTC query window let in the evening before).

### Find never covers the map; a save rings its pin (1 Oct 2026)
- Brennan: "if you click Saved you can't really tell where it's saved on the map." Approved mock: Find docked beside the map on a computer, a half sheet on the phone, the new pin pulsing.
- `FindSheet` `dock` prop: WeekMap passes "beside" (absolute, `right: calc(100% + 10px)`, 400 px, over the week) or "inside" when the map is widened. FullMapClient (phone) passes nothing: a 50dvh sheet, handle toggles 88dvh, wrapper `pointer-events-none` so the map above still pans. No dimming backdrop anywhere; Escape or ✕ closes.
- `lib/map/pulse.ts`: `coverFrom(mapBox, sheetBox)` works out what the sheet hides; `pulseAt` glides only if the place is outside the uncovered part (easeTo `offset`, never `padding`, which sticks to the map), then adds a 2 s two-ring marker (pointer-events none) and removes it.
- Saving does not pick a day: the pin goes on the map; drag it onto a day or let Plan my trip place it.

### Find shows where a place is; Plan my trip on every trip (1 Oct 2026)
- Brennan: "even when you click on an item, it's hard to know where on the map it is ... you just end up seeing pictures", and "like a trip like Europe it's way too zoomed out". Approved mock: find-where.png.
- `FindSheet` `onFocus(r | null)`: called when a place opens, on Back, and when Find closes (unmount). WeekMap and FullMapClient draw it with `lib/map/pulse` `showAt` (a purple pin, the searched-place colour) and remove it on the next focus, on Save, or on close.
- Zoom rule, `focusZoom`: zoomed out past ~10, glide in to town level (11); closer, keep the zoom. Used by both `showAt` and `pulseAt`, so a save from the list zooms in on a Europe-sized view too.
- The place page reads: name, `placeBlurb` (the travellers' reason, else Google's `editorial_summary.overview`, never the "Rated 4.7 on Google" line twice), distance from the hotel with a purple dot, facts, open/closed, then a small photo strip (96x64, arrows step 104). `editorial_summary` was added to `/api/places/details` (Atmosphere tier, already billed by rating/opening_hours).
- Plan my trip's button now shows on every owner's trip (the `toPlan >= 2` gate is gone). The sheet says "Every day is planned..." (no free day) or "Nothing saved to plan yet..." (free days, nothing saved), with no Plan button in either. The Europe test trip had looked like it was missing features because every place was already on a day.
- Test trip for Plan my trip: "Tuscany (test)" (40ba0edf-1033-4494-a52f-9a5d6ec6b012), a copy of Tuscany with only the hotel (and transit) on days and 47 saved pins.

- Live check on the Europe trip (1 Oct 2026): the first cut only moved the map when the place was hidden, so an opened place sat near the map's edge as a bare purple dot among purple food pins. `showAt` now always centres (glideTo `always`) and puts the place's name beside the pin, as the mock had. `pulseAt` (save) still moves only when needed.

### Start here on a new journey (1 Oct 2026)
- From the how-to storyboards: uploading a booking was three steps deep (⋯, Share & settings, Upload) and a new journey had no "start here". Approved mock start-here.png, with his two changes: each button goes on its own, and the upload names cars.
- `lib/plan/startHere` `startSteps(cards)`: Upload until a hotel, flight or rental car is on a day; Find until an activity or food place is on the journey (saved or planned). Notes, cut cards and an only-saved hotel don't count.
- `components/plan/StartHere`: the card. On the week it floats over the empty grid in a sticky, zero-height wrapper (top 150, width = the scroller's measured width, so it stays centred while the grid scrolls). Find dispatches `roam:open-find`, which WeekMap listens for. On the phone's day it sits above the stops (DayViewClient reads the journey's cards itself, again when the day's count changes); Find goes to `/map?find=1`, which FullMapClient opens; Upload uses the day page's own import input. CardTimeline `quietEmpty` drops "Nothing planned yet" under it.
- `components/trip/useBookingUpload`: the upload (file input, parse, the check-and-add sheet), shared by Settings' Bookings row and the week. The week's Bookings sheet Upload had done nothing; it now uploads too.


### Phone Find: controls scroll away; "Add to my days" (2 Oct 2026)
- Brennan, with a screenshot: "when you scroll through it you can barely see what's up there at the bottom". In the 50dvh half sheet the controls (title, Activity/Food, two rows of kinds, the search box) took about 280 of 450 px, leaving under one result.
- `FindSheet` on the phone: one scroller (`data-testid="find-scroll"`) holds the controls and the results, so the controls scroll away; scrolling past 12 px raises the sheet to 88dvh; opening a place drops it back to 50dvh so the map above shows the purple pin. On a computer the wrapper is `display: contents`, so the docked panel is unchanged (controls fixed, results scroll).
- The booking sheet's button reads "Add to my days" (was "Add to plan"; "Add N to my days" for several, "Adding to your days…" while saving), matching the toast "Added to your days" and the how-to video. The video review caught the mismatch.
- Uploading a booking on the week adds the cards to their days directly; it must not call draftCreated, which also opens Plan my trip's 'Planned N places · Undo' tray (found by the video 2 storyboard review, 2 Oct 2026; WeekBoard.test covers it).

### Rulings from the video storyboards (2 Oct 2026)
- **Dragging a pin from the map onto a day copies it, on purpose.** Brennan: otherwise "you won't be able to do the same thing twice". To move a visit, drag its card on the week. Don't "fix" this.
- **No directions button on a stop's card.** He had one and removed it. Don't re-propose it.
- **One Undo after Plan my trip on a computer:** the week's tray ("Planned N places on M days · Where to stay · Undo"). `PlanMyTripSheet` `trayUndo` (WeekMap passes `!wide`; the tray is hidden when the map is widened, so the toast stays then) skips its toast and sends its Getting there card ids as `roam:plan-travel`, which WeekBoard's `undoPlan` deletes with the planned cards. The phone keeps the toast.
- **The map's Find button reads "Find places"**, the same name as Start here's.
- **The shared link shows the hotel's note under "Tonight"**, folded (`<details data-testid="tonight-note">`) so it isn't printed under every night: `lib/sharedItinerary` `Stay.note`, taken from the stay's first (check-in) card. The hotel's note box tells the owner "Shows on the shared link. Keep door codes in Journey notes." Journey notes still never reach that page; their sheet now says "People who sign in can see these. The shared link doesn't show them."

### Shared link notes folded; Find's pin; Start here during Find (2 Oct 2026)
- **Stop notes on the shared link are folded** (`lib/sharedNote` `foldNote`): the first paragraph's sentences up to the first break at or after 60 characters, then a sienna "more" (`<details data-testid="stop-note">`) opening the rest. The 60-character floor is for Brennan's own fragment-style notes ("Florence, since 1953. Google 4.6 …"). A short note shows whole with no "more".
- **Never on the shared link:** the "**Intent**" heading Plan my trip writes (131 of 326 notes), and first-person hedging lines ("I cannot verify…", "I have limited verified operational detail…"): `cleanNote`, also used on the Tonight note. Notes in the database are unchanged; signed-in screens still show them in full.
- **Find's "you're looking at this" pin is navy (#1A1A2E) with an orange (#B0541F) ring** and a white halo (`pulse.ts` `showAt`, `LOOK_FILL`/`LOOK_RING`). It was purple, which is every food pin's colour.
- **Start here hides while Find is open:** WeekMap sends `roam:find-open` (true/false, and false on unmount); WeekBoard hides the sticky Start here holder. It comes back on close if nothing is saved yet.
- The plan tray says "on 1 day" (was "on 1 days").

### Three phone bugs from the Romania test journey (2 Oct 2026)
- **A push straight after a write can show the page from before it.** Next 14.2's router reuses a page it showed in the last 30 s, and one `router.prefetch` fetched in the last 5 min (the phone day prefetches the days either side). Plan my trip pushed to Romania day 1, prefetched 14 s earlier; the Vercel log has no request for that day between the insert and his pull-to-refresh. `router.refresh()` empties the cache, but a push made while it is in flight DISCARDS it (navigations win in the router's queue), so "refresh then push" on one line does nothing. `hooks/useFreshPush(data)`: refresh, wait until the host's server data comes back with the new cards in it, then push (5 s fallback). FullMapClient's Plan my trip and pick tray both use it; `FullMapClient.test.tsx` fails on a bare `router.push(...days...)` there. Any other "write, then open a different page" needs the same.
- **DayViewClient ignores new props**: `localCards` is a `useState` initialiser, so a `router.refresh()` on the day changes nothing on screen. Not changed here. Consequences read from the code, not yet seen on his phone: the phone toast's Undo after Plan my trip deletes the cards but the day keeps showing them, and Getting there cards that arrive after you land show only on the next visit.
- **Find's phone half sheet covered the map's bottom row** (fixed, z-70, 50dvh over Filter / Plan my trip / Find places, z-10), and since the morning's change its ✕ scrolls away, so the buttons "just basically disappeared". The row now sits at `calc(50dvh + 12px)` while Find is open, steps aside (display none) when the sheet is raised to 88dvh (`FindSheet onTall`), the Find chip hides while Find is open, and Plan my trip closes Find. Mapbox's controls ride up with `.find-open`, as `.stays-open` already did. Where to stay's sheet still covers the row; not touched.
- **Notes not written on Romania = the Anthropic credit was empty**, not code: every `/api/plan/notes` call in his session returned 400 "Your credit balance is too low" (Vercel log, 17:42-17:56 UTC), and no `note|` row has been cached since 1 Oct 03:06 UTC. Find's travellers' half fails the same way. `useCardNotes` re-asks on the next screen that shows the cards, so the notes fill in by themselves once there is credit. Check the log for that string before debugging notes.

### Four fixes from a new journey on his phone (2 Oct 2026, round 2)
- **Destination suggestions over the keyboard.** "The keyboard is so high that you can't see that it's giving you a suggestion of the place below it unless you scroll down." The list in NewJourneyForm is now `position: fixed` to the Destination row's measured box and goes ABOVE the field when the keyboard leaves no room below (`lib/ui/dropdownPlacement`: below if ~4 rows fit or below > above, else above; never taller than the room). "Visible" is `window.visualViewport` (height shrinks for the keyboard; offsetTop is how far the browser panned), re-measured on its resize/scroll and on any scroll. Scrolling the field to the top was considered and not done: the form body is shorter than the sheet, so it has no room to scroll without a spacer, and removing a spacer on blur shifts the layout under the next tap. Any other field with a dropdown on a phone should use the same function. jsdom cannot open a keyboard: `NewJourneyForm.test.tsx` fakes `visualViewport` and the row's rect.
- **Dates: picking both does not close the calendar; Done does.** Reverses the Sep 2026 click-audit "second tap closes" (his words: "people need to do their start and end date and then press Done"). The overlap/verdict line is now seen before confirming. Don't re-add the auto-close.
- **Find on the phone: Save drops the sheet to half (50dvh)**, as opening a place already did, so the pin is seen landing; `onTall(false)` brings FullMapClient's bottom row back above the sheet. `FindSheet.test.tsx` covers it.
- **Start here's "Upload a booking" shows only on the journey's first day** (earliest date) of the phone day, and only until a booking is on a day (`startSteps(cards, { firstDay })`; DayViewClient works out firstDay). Find places still shows on any day until something is saved. The week passes nothing (default true): one Start here over the week. `DayViewClient.startHere.test.tsx` renders the real DayViewClient with its children mocked; it is the pattern for any DayViewClient rendering test.

### How-to videos in the app (2 Oct 2026)
- Mock approved: `video-placement-mock.html`, both calls YES (a Videos tile in the journey menu; one video at a time on the computer's Start here card). Rule: the right video at the right moment, shown once; after that, only in the menu.
- **One config, one switch.** `lib/videos/howTo.ts` lists the three videos (id, title, length, file, poster, surfaces) and the rules (`forSurface`, `startHereVideo`, `listed`). The files are in the PUBLIC bucket `how-to-videos`, never in `public/` (Vercel storage). `videos.json` in that bucket (`{"<id>": version}`, >0 = on) is the ONLY switch: no file or a failed fetch shows nothing anywhere. The version rides on the URL (`?v=N`), so a new cut replaces the old at once.
- **Switch one on / replace a cut:** `node scripts/upload-video.mjs <id> <mp4> <poster>` (`--off <id>` to hide). It needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (not there as of 2 Oct 2026; Supabase → Settings → API). No code change, no deploy. A temporary anon upload policy was tried and refused by the permission classifier; don't route around it.
- **"Gone" = played or ✕'d.** Signed in: `users.videos_seen` jsonb (migration 014), written by `mark_video_seen(video)` — SECURITY INVOKER, so own-row RLS applies — plus a localStorage copy. A failed read counts every video as gone (prompts stay away; the menu still lists). The shared link: localStorage only (`roam:video-seen:<id>`), read after mount.
- Surfaces: Journeys empty state (`FirstJourneyVideo` replaces the pin tile); Start here (video 1 row on the phone's first day and the week; on the week, video 2's "Watch how · 1 min" line only on a LATER visit — the pick is snapshotted per mount, see `StartHere.test`); the shared page's strip (`SharedVideoStrip`, video 3); AppMenu's sixth tile "Videos" → `VideosSheet`. `VideoPlayer` is native `<video controls playsInline>`, portalled to `<body>` at z-95; ✕, Escape, swipe down close it. Sheet and player are portalled because the menu lives inside header stacking contexts — and kept out of AppMenu.tsx so `layers.test` still reads the menu's own z.
- Tests that render StartHere, AppMenu or SharedItinerary mock `@/hooks/useHowToVideos`; `components/videos/videos.test.tsx` runs the real hook with fetch and Supabase faked.

### Small fixes, same push (2 Oct 2026)
- **A place saved in Find lands as a pin at once** (FullMapClient `onSaved` → `registerNewCard` before `router.refresh()`); his Hanoi trip said "Nothing on the map yet" until a reload. `FullMapClient.test`.
- **A booking that can't be read says so plainly.** `/api/confirmations/parse` returned the raw error, so an Anthropic refusal ("credit balance is too low") reached the phone's toast as JSON. `lib/confirmations/readError` gives one plain line; the real error goes to the log. Other Claude routes may still pass raw errors through; check before trusting a toast's words.
- **Cover photos fall back to broader searches** (`lib/coverQueries`): "Viet Hung, Ha Noi, Vietnam" → "Ha Noi, Vietnam" → "Vietnam". A non-OK Unsplash answer stops the loop (a broader search won't fix a refused key).

### Plan my trip: the sheet asks the planner (2 Oct 2026)
- Hanoi test trip (b35e1cb6): the sheet said "6 saved places · about 3 days of places for 0.5 free, so some stay saved" and showed Plan the trip; pressing it toasted "Nothing to plan". Cause: the sheet summed day shares (the last day's 0.5) while `placeGroups` only puts a group on a day with room for its whole load (0.75), so half a day holds nothing. Brennan: "It shouldn't offer both."
- `planRoom` (lib/plan/draftRows) is the one answer: it runs `buildDraft` and returns free, saved, fits, days and the rows. The sheet's line, its states and its button all come from it, and pressing the button inserts `planRoom`'s rows, so what it says and what it does cannot differ. Never decide "can we plan" from `preview.free` again; free is for words only.
- States: nothing fits and nothing saved (with free time) → "Nothing saved to plan yet."; nothing fits and no free time → "Every day is planned."; nothing fits with free time → "No room for what's left." + "Only half a day is free, and each place left needs more than that." (or "N days are free, but none of the places left fit."). No Plan button in any of them.
- The line counts places, not days: "8 saved places · 2 fit, so 6 stay saved" / "all fit, on 3 days". Never show a fractional day; `dayWords` says "half a day", "a day and a half", "10 and a half days".
- Fixture: `lib/plan/fixtures/hanoi.json` (that trip's days and cards from the live DB, place fields trimmed); used by draftRows.test and PlanMyTripSheet.test.

### How-to video player: centred on a computer (2 Oct 2026)
- `VideoPlayer` was full screen everywhere; on a wide monitor that was too much (Brennan). At 768 px and up (`matchMedia`, the same breakpoint as `md:`) it is now a centred frame over the page dimmed to rgba(14,14,22,0.72): `widePlayerSize` (lib/videos/howTo) = two-thirds of the window's width, max 960 px, max 80% of its height, at the file's own shape (read on `loadedmetadata`; 16:9 until then, 4:5 kept). ✕ sits just above the frame's top-right; ✕, Escape or a click on the dim closes; a click on the video does not. Phone: unchanged, full screen, swipe down closes.
- Rendering tests in `components/videos/videos.test.tsx` for both widths (jsdom has no matchMedia, so the default render is the phone path; the computer tests stub matchMedia and innerWidth/innerHeight). `data-layout` = "full" | "centred" on the dialog.

### Start here goes once stops are planned; Where to stay glides in ~1–1.4 s (2 Oct 2026)
- **Start here hides, whole card, once a stop is planned** (`lib/plan/startHere` `isPlannedStop`: an activity or food place on a day with status `in_itinerary`). Brennan: his Japan journey (46 stops on its days, its 6 ryokans all only `interested`) still showed "Upload a booking" on day 1, wrong for a journey well past its start. Both buttons and the video 1 row go with it (the video row lives on the card); Bookings stays in the menu, the Videos tile still lists the video. A place only saved, or on a day but `interested`/`cut`, does not count. Fixture: `lib/plan/fixtures/japan-start.json` (that journey's 94 cards, place type/sub_type only), used by startHere.test, StartHere.test and DayViewClient.startHere.test. Over all journeys on 2 Oct, only empty ones and Italy 2027 / London / Sandra (0 stops planned) still show it.
- **Where to stay's map moves are timed by `lib/map/glide` `stayGlide`**, not Mapbox's distance-based flyTo: Osaka ↔ Tokyo (~400 km) took ~4.3 s on a computer and ~5.7 s on a phone at zoom 12–13 (computed from Mapbox's own flyTo formula). Now 0.9 s (next door) rising on a log scale to 1.4 s (≥300 km). Under 25 km it eases straight across (fitBounds `linear: true` / easeTo); further it keeps flyTo's arc, because an easeTo across 400 km at street zoom pans over every tile between. His ruling on feel: "don't make it aggressive and jerky… it just needs to not lag or look jumpy." Both FullMapClient (phone) and WeekMap (computer) use it for the stays' fitBounds and the focused stay; `glide.test.ts` reads both files.
- **Trap: Mapbox `maxDuration` is not a cap.** A move longer than it gets `duration = 0`, i.e. a jump-cut. Always pass `duration`. `glide.test.ts` fails if either map file uses `maxDuration`.

**Video 4's "Your trip's started" card (2 Oct 2026):** surface `trip-underway`
in `lib/videos/howTo`, rendered by `components/videos/TripUnderwayVideo` at the
top of the phone's day. The day page now passes `phone` (lib/device, server UA)
to `DayViewClient` for everyone, not just to redirect owners — a guest on a
computer still gets the day view, so "phone only" cannot be read from the page
existing. "Under way" is `isUnderwayLocal` (lib/isSameLocalDay), computed after
mount because the server is UTC; it waits for Start here's card read so the two
never show together. Faking "today" in a render test:
`vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime` — faking all
timers stalls the async reads the day view does after mount.

### A booking dated outside the journey is kept, on the nearest day (3 Oct 2026)
- Before: ConfirmationPreviewSheet's `findMatchingDay` fell back to `days[0]` for any date it could not find, so a flight home the day after the end went on Day 1 without a word, and a check-out after the last day defaulted to "After the trip's last day" (no check-out card). Now `lib/confirmations/outsideDates` decides: `dayFor` = own day, else the nearest edge (a gap INSIDE the journey still returns null → Day 1 as before); `bookingOutside` = one plain sienna (#B0541F) line per booking ("AC 890 flies Mon 23 Aug, a day before the trip starts. It'll go on Tue 24 Aug.") plus "Extend the trip to …" covering every date it has (a stay wider than the journey extends both edges).
- The reader's flight `date` is the DEPARTURE day, so the line says "flies", never "lands" — there is no arrival date field.
- Extend = `lib/confirmations/extendJourney`: Settings' write (planDayChanges over fresh days → trips row → day updates → inserts with `Day N` names), growing only — it refuses any range that would remove a day. The sheet holds its own days after that; on close/save it calls `onDaysChanged`, default `window.location.reload()` because WeekBoard/DayView keep days in useState and a router.refresh would not show the new day.
- `shortDay` spells months by hand: Node's ICU writes "Sept" in en-GB and browsers differ.
- The check-out select now allows the check-in day itself (`>=`), so a stay clipped to the last day can still check out on it.

### Plan my trip: saved food goes on days already planned (3 Oct 2026)
- Muskoka (8bd1f3c0): Santa's Village, Treetop Trekking and Dwight Beach on days, two Huntsville cafés and the Old Station (Bracebridge) still saved, and the sheet said "No room for what's left". Cause: meals only ever joined a NEW day's group (dayGroups, MEAL_KM 3), and a day with a sight is free 0, so once every day had a sight no meal could be planned. Not planRoom's fault (98add14 only made the sheet tell the truth about it).
- `lib/plan/mealsOnDays` `mealsOnPlannedDays`, run at the end of buildDraft over the food the groups did not take: nearest day with a sight within NEAR_KM (8 km; planned days are driving days, Treetop is 5 km from the cafés); coffee (any food but restaurant; bars excluded) = 45 min ending 15 min before the day's first timed card, not before 8; restaurant = lunch 12:00 if nothing is booked over it, else dinner from 18:00 or after the last card, by 8 pm; one coffee / lunch / dinner a day counting food already there; inside that day's opening hours; never over a timed card or airport bound. What cannot go returns a plain reason ("It's closed on Sun 11 Oct, the only day near it.").
- `planRoom.meals` = { placed, left }; the sheet lists them under the count line (`data-testid="plan-meals"`): "Coffee at X, Sun 11 Oct, before Y." / "Z stays saved. <reason>". Fixture `lib/plan/fixtures/muskoka.json` (live DB after his run); mealsOnDays.test + PlanMyTripSheet.test. Henrietta's is closed Sundays, so only Threshold and the Old Station plan.

## Verifying phone-only pages (5 Oct 2026)
- The `window.open(..., "popup=yes,width=430")` trick is 430px wide but still sends a DESKTOP user agent.
  The day route picks phone vs computer from the server UA (`lib/device` `isPhone`), so in that popup
  `/trips/{id}/days/{dayId}` redirects to `/plan` and you never see DayViewClient/DayMap. Use the
  built-in browser pane's `mobile` preset: it sends an Android UA with sec-ch-ua-mobile ?0, and since
  7034cfe `isPhone` lets the phone UA win, so the pane gets the real phone day page (verified 5 Oct:
  Tuscany Day 1, map + 7 pins). Navigate with the pane's navigate tool after setting the preset.
- The desktop Map tab sidebar is retired (7034cfe); owners get the Filter pill on every screen.
- The same popup on `/plan` downloads mapbox-gl (1.6 MB) because PlanSwitch server-renders the week
  (WeekMap) before swapping to PlanBoard. Real phones never reach /plan, so that cost is not a phone cost.
- Desktop pin popups (WeekMap, FullMapClient) slide the map down when the popup would overhang the top:
  MapPinPopup reports its HEIGHT via ResizeObserver and the host computes the top from its current pin
  position (`lib/map/popupRoom`). Measuring the popup's top directly was a render stale and only
  panned part way (live: top -104 px on Tuscany).
- DayMap waits for idle on a phone before starting Mapbox (`lib/map/mapGoNow`); desktop starts at once.
- **Never `git worktree remove --force` a worktree whose node_modules is a junction** (5 Oct 2026): the
  delete follows the junction and empties C:\Users\brenn\roam\node_modules. Remove the junction first
  (`cmd /c rmdir <wt>\node_modules`), then the worktree. Recovery: `npm ci`.

## To book: Flights / Stays / Car at the top of Bookings (6 Oct 2026)
- Mock approved: https://claude.ai/artifact/DToVaxpZebi7wdQSzr56GB. `components/plan/ToBookSection` sits at the top of
  DocumentsSheet (every host gets it: phone + computer menu "Bookings", Settings' Bookings row); the uploads follow
  under an "Uploaded" label, unchanged. **Owner only** — it loads its own rows and renders nothing unless
  `trips.user_id` is the session's user (guests and cohosts never see it; the shared link has no Bookings).
- Rows come from `lib/booking/checklist` `checklistRows`: ticked automatically from cards ON THE DAYS (not
  interested/cut): flight_arrival/departure cards; hotels covering every night via `stayRuns` (the one reader);
  a rental car = `isRentalCar` in lib/bookings/summary (sub_type is `transit`, there is no car type). A manual
  "Booked"/"Not needed" in `trips.booking_checklist` (jsonb, migration 016) wins over everything. Writes go through
  `queuedUpdate("trips", …)` with a toast + Undo. Stays' open run is searched in the town of that night's plans
  (Tuscany's 31 Aug gap → Firenze, as the mock shows), else the stay beside the gap, else the destination.
- **Kayak URL rules (lib/booking/kayak, shapes verified live by Brennan 6 Oct 2026):** the host is the
  person's own Kayak site (`kayakBase`, home country then passport), because Kayak prices in its regional
  site's currency: Canada `www.ca.kayak.com` (**kayak.ca does not resolve — DNS**), UK `kayak.co.uk`, AU, IE, DE,
  FR, IT, ES, NL, CH, MX, IN (all three shapes curl-checked 6 Oct); US and the rest `www.kayak.com`. Flights need IATA codes; **a town in
  the route is silently dropped**, so no codes = the plain /flights page. Several arrival airports comma-join
  (`YYZ-FLR,PSA`). Stays: `/hotels/Town/in/out/Nadults/Kchildren-a-b/Rrooms` with the **plain English town, no country**
  (tested live: "Florence-Italy" and "Lisboa-Portugal" opened the AIRPORT, "Roma" opened Roma, Queensland, "Firenze"
  a hamlet; "Florence", "Lisbon", "Rome" the city) — `englishTown` maps local spellings; a comma falls back to the
  generic stays page; a region ("Tuscany") is not a Kayak place. Rooms =
  ceil(people/4); 1 room and no children are left out. Cars: `/cars/PSA/2027-08-24-14h/2027-09-04-10h`, pick-up
  two hours after a known landing else 14h, return 10h. Outbound is the day before the start when there are no
  flight cards and home and destination are different countries outside one region (`overnightOutbound`).
- Arrival airports: the journey's own flight cards (`arriving_at`/`origin_airport` codes) first; otherwise
  `POST /api/booking/airports` asks Haiku once per destination EVER (find_cache `airports|<destination>`, no
  expiry, even an empty answer), owner only, quota `bookingAirports`, spend-capped. The sheet asks lazily
  (`needsAirports`) — only when Flights or Car is open.
- **Search all, seats, Where to stay, real prices (6 Oct 2026, his yes to all four):** an OPEN row has a checkbox
  ("include in my search", ticked by default, this visit only); booked/skip rows show the ✓/dash, not a control.
  Booked / Not needed / Clear (and "What did it cost?" on a hand-booked row, "Where to stay" on a booked Stays row)
  sit behind the row's ⋯. One button under the rows ("Search flights, car & stays") runs `lib/booking/search`:
  Kayak tabs first via `window.open(url, "_blank")` in the same click (NO "noopener" feature — with it
  window.open returns null even when it opened), then Where to stay. A null return = blocked (iPhones may allow
  only the first): the rest stay as a "Next: Car ↗" button, one tap each, and the sheet does not leave until the
  Kayak steps are done. Stays (row or search) opens Roam's Where to stay by the old menu tile's exact path
  (`whereToStayHref`: <768px `/map?stays=1`, else `/plan?stays=1`) and closes Bookings (`onLeave`). A cruise
  keeps Kayak for Stays. **The journey menu has no Stay tile any more** — the Stays row is the door (plus Plan
  my trip's bar on the week). Not added: "Search hotels on Kayak" inside Where to stay (not a one-liner there).
- Cars carry Kayak's seats filter (verified live 6 Oct): ≤4 none; 5–6 `?sort=rank_a&fs=carcapacity=pas_5_6`;
  7+ `pas_7_X`; 10+ also says "you'll need two cars" on the row (`carCapacity`, `twoCars` in kayak.ts).
- Prices: the booking reader (CONFIRMATION_PROMPT) returns `total_paid` + `paid_currency` for flights, hotels
  and cars, ONCE per booking; `onePricePerBooking` drops a repeat under the same reference (Rome's AC890 legs
  share B24EDV). Stored as `details.paid_total`/`paid_currency` on the OPENING card only — the outbound leg,
  the hotel's check-in card, the car's pick-up card; `closingDetails` strips it from check-out/drop-off cards.
  Uploads before 6 Oct have no price and are NOT re-read (Claude money). A hand "Booked" may carry a cost:
  `booking_checklist = { stays: "booked", costs: { stays: { amount, currency } } }` (`storeChecklist` keeps a
  cost only while the row is Booked; default currency = trip_budgets.currency, else the destination's).
- Budget (`lib/budget/booked`): flights / car = sum of paid; accommodation = paid + nightly rate × nights not
  covered by a PRICED hotel run (stayRuns) — a hand-booked Stays with a cost counts every night. Converted on
  the screen at its own rate (home 1, the journey currency at fx, else REFERENCE_RATES; no rate = left out).
  Lines show "Booked" / "Booked · 4 of 6 nights" and no inputs when all paid; the header reads "booked $X ·
  still estimated $Y". **Contingency is a plain share of the whole trip**, paid or not (23 Dec 2026). Both sources add.

## Bookings rebuilt to one job (6 Oct 2026, later; mock v4 approved, same artifact)
**Supersedes the "To book" layout above** (the checkbox, the ⋯, "Search flights, car & stays", the "Uploaded"
label, the dark "Upload a booking" button, the empty-state block). Logic is unchanged: auto-ticks, Kayak URLs,
seats, Where to stay, costs/budget, blocked-tab "Next", owner only, toast + Undo.
- **Smaller (22 Dec 2026, "too big and cumbersome"), and it wins over the lines below:** one line per row, in the box Settings' rows sit in (`ui/boxedRows` BOXED_ROWS; no overflow-hidden, the hold menu hangs over the edge). The outlined "Upload a booking" stays as it was (he rejected a small one). Gone: "Book N on Kayak" (he disliked a wide dark button here and on the pin card; the rows open Kayak), "Add one yourself" ("why would someone ever do that? the whole point is to upload"; a file Roam can't read still opens the sheet to type it in), "Everything's booked". Rows with no lines and no box "just float". Stays leads with the nights (`nightsFirst`), so a cut-short name never hides them.
- Owner: title "Bookings", three rows (`ToBookSection`), ONE mark each — ○ ink outline to book, filled green
  (#1D7A55) ✓ booked, dashed – not needed — title, one short line (no truncate), faint ›. The **mark** (44px)
  opens Booked / Not needed / Clear (+ What did it cost?, + Where to stay / Open the confirmation when the row's
  tap goes elsewhere, + Remove the upload for a `documents` record). The **row** is the tap: `lib/booking/files`
  `rowTap` — open → Kayak (a real `<a target=_blank>`) or Where to stay; booked → its file (several unfold under
  the row), else Where to stay for Stays, else `/trips/:id/days/:dayId` of its card; Not needed → the menu.
- Lines (`checklistRows`): "Toronto → Pisa · 7 people" (`airportCity` in kayak.ts; unknown code shows the
  code), "Villa Zambaldi · all 11 nights" / "4 of 6 nights booked" / "Lucca · 11 nights", "Pisa airport · 7
  seats" (", two cars" at 10+), "Marked booked" / "Paid €1,450". `rowLine` swaps a booked Flights/Car line for
  "Air Canada · confirmation" when an upload sits in the row.
- One primary button "Book N on Kayak" (`bookLabel`; N = rows still to book, Stays included; hidden at 0).
  Not needed rows are out — that replaced the include-in-search checkboxes. Under it the quiet link "Upload a
  confirmation" (the host's same `onImport`), then "Other files (n)" only when an upload matches no row.
- Uploads → rows: attachments by their card (`rowForCard`: flight sub_types, `isRentalCar`, hotel); `documents`
  by `document_type` (`rowForDocument`). A `documents` row holds NO file (just parsed_data) — it names the row
  but cannot open; only card attachments (signed URLs) open in FileViewer.
- Not the owner: `ToBookSection` calls `onOwner(false)` and DocumentsSheet shows the plain file list (plus the
  upload link if the host passes `onImport`, i.e. a cohost); nothing at all → "Nothing has been added yet."

## Designer audit, batch A (6 Oct 2026): card sheet, week day names, three bugs
Mock: https://claude.ai/artifact/4r2r4qi1gCUearqXiKnCrB. Approved scope only — the map's Select disc and + / −
stay (Select is the lasso's only door).
- **Card sheet:** no "1/10" counter on the gallery (arrows + swipe page it; dots still for ≤5); the Google
  credit is hidden only when it is the place's own name (`lib/places/photoCredit` `isOwnCredit` — the business
  uploaded the photo); a photographer's credit stays (Google attribution). No duration beside the times. No
  "Notes" label while reading (each detail component shows it only with Add details on). The generated note's
  "Open … that day" point is hidden when the sheet shows an Hours row: `FieldRow`'s `NoteDisplay` context, set
  to `lib/plan/notes` `withoutHoursLine` by the sheet — display only, the stored note is untouched.
- **Booked lives in the ⋯** (a `menuitemcheckbox` with the switch; the menu stays open). Same write as the old
  row (`saveTopLevel("confirmed")` → `onCardUpdate`), so CardBadges' Booked, the Estimate and Re-plan read it
  as before. The ⋯ now shows for any bookable card (guided / logistics / restaurant), not only scheduled ones —
  a saved restaurant's ⋯ holds Booked alone. The To book checklist does NOT read `cards.confirmed`.
- **Week day names:** the header prints `days.theme` (what he typed) and nothing else; `autoDayTitle` is only
  the rename box's placeholder there. Typed vs automatic IS distinguishable: automatic names are computed,
  never stored (Tuscany/Japan/Rome have no themes; Palm Springs, Santa Barbara, Last Week of Summer do).
  PlanBoard, DayViewClient, the shared page and the rest keep their own rules.
- **`lib/noteLead`** (moved out of CardSurface): the note's first real sentence, past `**Intent**`. The week's
  opened day (`noteLine`) and the map pin's folded line use it; the pin's open note renders `renderEmphasis`
  (bold headings, as the sheet). Never print a note's first line raw.
- `md:italic` escapes globals.css's `.font-display.italic` neutraliser (a breakpoint class is a different
  class). It put his Profile name in italics on the computer; `houseRules.test.ts` now forbids `sm|md|lg|xl:italic`.
- Find's meta line is text, not flex items: the "·" sits between distance and source with `\u00a0` either side.

## Designer audit, batch B (6 Oct 2026): map pin card, Find's Save, Plan my trip's planned state
Approved scope only. Find KEEPS its two-level filters (Activity / Food, then kinds — one long row was rejected
29 Sep); only its Save buttons changed.
- **Map pin card (MapPinPopup, both WeekMap and FullMapClient, phone and desktop):** the bin beside the ✕ is
  gone; "Remove from map" is a quiet dotted text link at the bottom of the card, always there when
  `onCardDelete` is passed, hidden while a confirm or the day list is open. Same doors as the bin
  (`handleTrashClick`): saved pin → "Remove this place from your map?"; scheduled → "Take it off the day";
  the host's toast + Undo arrive through `onCardDelete`, unchanged. One star + "4.7" (`OneStar`, the sheet's
  #B45309 star) instead of five. The name wraps to two lines (`line-clamp-2`), heart top-aligned. No name or
  counter on the photo (PlacePhotoGallery, batch A). The folded note uses `lib/noteLead`; opened, `renderEmphasis`.
- **Find's row Save:** a white outlined "+ Save" (inset 1px ink at 18%), then green (#1D7A55) "✓ Saved",
  disabled. The marks are `aria-hidden`, so the button's name stays "Save" / "Saved". The opened place's
  full-width "Save to your map" is unchanged (it is that screen's one primary action).
- **Plan my trip:** the how-to line ("To plan more, take some places off a day…") is gone from both full states.
  Two or more saved food places that cannot go on a day collapse to one line — `lib/plan/mealsOnDays`
  `leftLine`: "N food places stay saved: those days already have their meals." only when every one is
  `why: "full"`; a mix (one shut, one far) says just "N food places stay saved." and each name keeps its reason
  under "See which". One place keeps its own sentence. `MealLeft` carries `why` ("full" | "closed" | "far").
  "Remove what Plan my trip added (N places)" stays (the only way back) as a quiet grey underlined link, not
  sienna; "See which" never hides it.

## Taps audit batch (6 Oct 2026)
- **Finger-sized targets, no visual change:** an `aria-hidden` absolute span with a negative inset inside a
  `relative` control (the time chip in CardSurface was first). Never let the span reach a neighbouring
  control: between two controls use at most half the gap; never past an `overflow-hidden` edge (it clips the
  hit area too) or a toast's own box. A clipped circle (the Journeys avatar) gets its span on the link, outside
  the circle. `src/components/ui/tapTargets.test.tsx` holds the insets; change both together.
- **`onCardDelete(id, takenOff?)`:** CardBottomSheet and MapPinPopup pass `{ savedId }` when "Take off this
  day" / "Take it off the day" ran (the place stays saved; `savedId` is the saved copy unscheduleCard made, or
  null). Day view toasts `lib/takenOff` "Taken off Fri · still on your map", the Map tab "Taken off Day 3";
  both Undos delete that saved copy and re-insert the card. Other hosts ignore the second argument.
- **Booked pill is status only** (CardBadges, no `onToggleBooked`): its one-tap un-book had no toast or Undo.
  The Booked switch in the card sheet's ⋯ menu is the one door.
- **Plan board Find below lg:** the map panel is `hidden lg:block`, so WeekMap opens Find undocked, portalled
  to `document.body` (the phone's half sheet) unless lg or the map is widened.
- **Map pick tray** shows at every width (was `md:hidden` while Pick more / long press worked on a computer).

### Taps audit, second batch (6 Oct 2026)
- **Several bookings in one pick:** `useBookingUpload` takes `multiple` files, reads each through the unchanged
  `/api/confirmations/parse` three at a time (`lib/confirmations/batch`, max 10 per pick — each is a paid read
  under QUOTA.parseBooking), and opens ONE ConfirmationPreviewSheet. More than one booking = compact rows
  (eyebrow, title, `whenLine`, Edit); one booking = the full form as before. One `documents` row per file;
  `onCardsCreated` passes `docIds` third so Undo removes cards and records. Toast: `addedMessage`.
  **Every upload door is the hook (6 Oct 2026, later):** the phone's day (Start here "Upload bookings" + ⋯ →
  Bookings), the Map tab and the Plan board moved onto it; their own parse/input/sheet code is gone, and
  `trip/uploadDoors.test.ts` fails if a host reads /api/confirmations/parse, renders `type="file"` or
  `<ConfirmationPreviewSheet` itself. The hook loads the sheet with `dynamic(reloadOnStale(…))` so the day
  page keeps it out of its bundle (lazySheets.test). Hosts render `upload.element` and their own
  "Reading…" pill from `upload.readingLabel`; a read failure is the hook's toast (the old 4 s pill is gone).
  The Map tab's `onAdded` also takes pins off for deleted ids, so Undo clears them. The picker accepts PDF +
  images only — the old `.eml,.txt` accept was wrong (the parse route rejects them with a 400).
- **The week's empty hour suggests places** (`plan/HourSuggest`): saved first (`lib/plan/hourSuggest`),
  then Google via /api/places/autocomplete with the trip's bias; a Google pick goes through bulk-import.
  Enter with nothing highlighted is still a plain note.
- **Journeys ⋯ Archive and Past journeys' restore** show the one toast with Undo, and say so on failure.

### Taps audit, batch A (6 Oct 2026)
- **Directions remember the app** (`lib/directions`, `ui/NavigationSheet`): Google opens `/maps/dir/` with
  `destination` (lat,lng or address) + `destination_place_id`, no forced travelmode. "Remember my choice" is ON
  by default; the app lives in localStorage `roam:directions-app`, read in an effect. Remembered: the card
  sheet's address opens the app directly, with a quiet "Use Waze instead" / "Use Google Maps instead" under it
  that opens the other once and switches. **The map pin card's directions disc uses it too** (MapPinPopup,
  6 Oct 2026, later): remembered app → straight to the route; none → NavigationSheet, portalled to
  `document.body` because the desktop popup's `transform` would otherwise pin the fixed sheet to the popup.
- **Map search knows what is pinned** (`lib/map/savedPlace`): a result whose Google id is a pin on this journey
  shows a teal filled pin + "On your map"; tapping it goes through `handleSidebarCardSelect`, not the add sheet.
- **A pin on a day says which** (MapPinPopup): "Day N · Tue 25 Aug ›" links to `/trips/<id>/days/<dayId>`
  instead of "Put on a day". Unscheduled pins unchanged.
- **Preview from the add sheet adds to that day**: CreateCardSheet's `onPreviewCard(card, add)` hands over the
  row's own Add; CardBottomSheet `addToDay={{ label, onAdd }}` makes the button "Add to Tue 25 Aug", closes back
  to the sheet (row reads "Added ✓"). Without the prop, "Put on a day" is unchanged.
- **A Google add from the day's add sheet toasts** "Added <place> to <dayLabel>" with Undo (needs `dayLabel` +
  `onCardRemoved`; the Plan board's composer passes neither, so it stays silent). A failed place save toasts.

## The travel leg (7 Oct 2026, mock d13)

- A card is a **leg** when its place is logistics/transit (ferry/train if those sub_types ever exist) AND
  `details.from = { title, lat, lng, google_place_id?, place_id? }` is a real point. The place stays the END
  (pin, photo, directions); `details.mode` is drive|bus|train|ferry, `details.mode_label` optional words
  ("Overland truck", "Border crossing, Malaba") read before the mode's word. No schema change.
  `lib/travel/leg` is the one reader: isTravelLeg, legTitle, legSubtitle, legDurationMins, shouldDrawLine,
  legLines, withFrom, defaultFromForDay.
- Row: title "From → To" in full (a named "A → B" title wins: imported tour legs name the town, the pin sits on
  a gate), subtitle "{mode word} · {duration}" with the mode glyph, time chip stacked start/end.
- Sheet: `components/cards/TravelLegPanel` (From editable via autocomplete → details, no places row written;
  To; mode pills). Shown on every transit card, so a plain transit stop can be given a start. A leg's title is
  not editable (it would rename the end place). Changing From retitles a named leg's A (withFrom).
- Day map: dashed line only for legs >= 60 min (untimed: >= 60 km straight-line; never < 0.5 km), 1.5px,
  opacity 0.4, PIN_COLORS.logistics; a dot at the start, the mode glyph at the middle, fit includes the start.
  The journey Map (FullMapClient) draws them too, through the shared lib/map/legLayer.ts (4df1601, 7 Oct 2026).
- Hand-add: CreateCardSheet holds a station/port pick (no auto-add) to show From, defaulted to the hotel
  covering the night before (stayRuns via defaultFromForDay; useDefaultFrom fetches days + cards once).
- The G Adventures test journey's 63 "<Mode>: A → B" transit cards were converted 7 Oct 2026 (from = the
  previous card's place when it names A, else last night's hotel when it names A, else the previous leg's end).
  The four "around …" loops and "Tour ends in Nairobi" were left as stops.

## Toast placement and the phone-harness tap batch (7 Oct 2026)
- **The toast is a lane + pill:** `fixed inset-x-4` (full width minus 16px gutters, `pointer-events-none`) holding a
  centred `max-w-[420px]` pill. Never `left-1/2 -translate-x-1/2` on a fixed box: it only gets the right half of the
  screen to grow into ("Lisbon tomorrow · 2 still to book" wrapped to four lines).
- **Toasts stand off an open sheet** (phone only): `openSheetTop` (Toast.tsx) asks `elementsFromPoint` at the screen's
  bottom-centre for a `position: fixed` layer at z-60+ and takes the tallest non-full-screen box under it as the panel
  (`offsetHeight`, so slide-in/drag transforms don't matter); `lib/ui/toastPlacement` puts the toast 8px above it, or at
  `top: 8px` when the sheet leaves no room (card sheet 95dvh). Re-measured on a MutationObserver while a toast is up.
  No sheet needs a marker; a new sheet only has to stay at z-60+ and bottom-pinned.
- **Controls that ride ABOVE a sheet are marked `data-toast-clear`** (7 Oct 2026, "delete a pin ... the legend at the
  bottom disappears"): the Map's Filter / Plan my trip / Find row sits 12px over Find's half sheet and the Filter's pills
  grow up from it, so the toast (8px above the sheet) landed on the row for 6 s. `toastClearTop` (Toast.tsx) takes the
  highest marked box's top and `toastPlacement({ clearTop })` stands the toast above it; a closed row low on the screen
  changes nothing. A new floating control near the bottom gets the attribute. Harness: `/dev/phone/map` and `map-one`
  render FullMapClient over real Mapbox tiles (the only screens whose network is on: stub `passHosts`, and phone-check
  lets the Mapbox hosts resolve only when a map screen is in the run).
- **Tap targets left under 44px on purpose:** card-sheet header discs 34×44 (28px discs 6px apart); the card sheet's
  address 17px (4px between the editable title and the time chip); the day header's date 35px when the weather line
  is there (two stacked controls in a 58px header); the shared page's "Tonight: <hotel>" inline link (inside the
  row's own summary, which takes the tap); Mapbox's logo (theirs). `scripts/phone-check.mjs` still lists these.
  Not yet decided: the Add-to-this-day type pills (Activity … Medical) are 26px tall with 8px between rows, so a
  44px target would land on the next row; it needs a spacing call, not an inset.
- **The slim travel leg (7 Oct 2026, mock t05):** card sheet = route title, one quiet "From Lusaka · change" line
  (LegFromLine; the search opens at the top of the body), the address line kept under it (it is the only Directions
  door), the caption once, pills behind "Change how you travel". Hand-add = From only; pills once From is set, none
  picked; no mode means no mode word (legModeWord returns "") and withFrom no longer sets drive. Harness screens:
  card-leg, add-leg (no stay the night before), add-leg-from (last night's stay).

## Copy to new dates (7 Oct 2026, mock t07)
- Doors: Settings, and a past journey's ⋯ (which has no Settings). Not an upcoming card's ⋯: that menu is Settings / Archive / Delete, three rows (his call, 22 Dec 2026).
- Doors, owner only: a past journey row's ⋯ (`PastJourneysList`, new `ui/JourneyMenu`, 44px rows) and
  Journey settings' manage row. Sheet: `trip/CopyJourneySheet` (start = same weekday
  52 weeks on, end follows; ages a year older via `agesOn`; switch for saved places, hidden at 0).
- `lib/trips/copyJourney` is the one rule (pure); `POST /api/trips/copy` writes as the user (RLS + explicit owner
  check): trip, days, cards in three statements, and `deleteJourney` on the new trip if days/cards are refused.
  No migration. No share_token, no trip_members, `booking_checklist: {}`, lists not copied (list_id null).
- Copied flights / hotels / rental cars / anything confirmed come back `confirmed: false` with
  `details.to_book = true`; booking-only keys stripped (confirmation, flight_number, seat, paid_*; a "found"
  cost_source with its cost), check_out / check_out_date / end_date / drop_off shifted by the day offset.
  `isToBook(c)` = to_book && !confirmed — the card sheet's Booked switch ends it with no extra write.
  Placeholders never tick Bookings rows or the Settings Bookings lines (selects now read `confirmed`); the Stays
  row names last time's hotel: "11 Howard · 22–25 Jul · book again". CardBadges shows "To book" for them.
- Upload onto a placeholder (`lib/confirmations/fillPlaceholder`): same day + same place (or Google id) → a
  booked card keeps old behaviour (missing time only); an unbooked one takes the booking's times and booking
  keys and loses to_book. Flights prefer the same kind (arrival/departure) at that airport.
- Harness screens: past-menu, copy-sheet, copy-sheet-dates.

## Session recording (Microsoft Clarity, 8 Oct 2026)
- `components/ui/SessionRecorder.tsx` (root layout) loads Clarity project `yuj39nvz5w` via `lib/sessionRecording.ts`.
  Live hosts only (`LIVE_HOSTS` in lib/siteUrl), never for Brennan's own emails (incl. `+` aliases), signed-out guests ARE recorded.
  Identify sends the Supabase user id (Clarity hashes it), never the email. Keep Clarity masking on "Balanced" or stricter.
- To stop recording: set `NEXT_PUBLIC_CLARITY_PROJECT_ID=off` in Vercel and redeploy. The privacy page names Clarity; keep them in step.
- Short links for posts live in `next.config.mjs` `redirects()`: /ig, /reddit, /beta → `/?utm_source=…` (307). `src/lib/shortLinks.test.ts` pins them; add a row to both when a new channel gets a link.

## Reverted 8 Oct 2026: phone "one page" day map (do not rebuild without him asking)
Four commits (bbf019a, f532668, cb36b20, 614cef0) opened the journey map in place on the phone's day page, focused it on a day (tap again = whole trip), and tried several pin layouts on the strip and map: merged count pins with a colour ring, a fan-out, side-by-side rows. All reverted at his request the same evening: "we're not going in the right direction at all". What he rejected along the way, in his words: clustering ("it just looks like a huge blob"), pins nudged side by side ("the pins move depending on whether I zoom in and out"), a filled or grey pill for the chosen day ("looks absolutely terrible"), a merged one-row header. The day view, strip and Map screen are back exactly as of 2fbc4c0.

## Front door, first run and the funnel (10 Oct 2026)
- `/` is `components/landing/LandingPage.tsx`: product first, no stock photo (the Amalfi photo page
  of 26 Sep and its 500 KB jpg are gone). Atoms, palette, the three plates and `DEMO_JOURNEY` (the
  public New York page a stranger can read without an account) live in `landingAtoms.tsx`.
  Tagline "The whole trip, in one place." (his "amazing"); subhead is his Instagram bio line;
  "Your first journey is free." under every Google button (24 Nov 2026, the paywall). Keep the words matching the bio.
- First sign-in (24 Nov 2026, replaced the self-opening form): `components/trips/FirstScreen.tsx`, shown
  until there is a journey besides the example (`onlySample`): Plan a journey beside an "Example" tile.
  The example (`lib/sampleTrip`, Paris and Normandy, 8 days) is built only when tapped, then is a normal
  card. `plan.ts` is pure and tested; dates are the first Thursday of the next June (closed days).
  SAMPLE_TITLE is matched by the paywall trigger; SAMPLE_NAME is what the card shows.
- Funnel counting is in Clarity, not Vercel (Web Analytics is off; his dashboard toggle).
  `lib/funnel.ts`: `funnelEvent` (landing_view, landing_demo, signin_google, signin_email,
  trip_created) and a `source` tag from `utm_source`. Silent when Clarity isn't loaded. Add a
  stage only for a question someone will actually ask.
- The growth audit brief is roam-ship §3f. Not done: Plan my trip inside Start here (needs a
  mock), a return email (no sending domain), pricing (no paywall stays).
- Start here gained a third row, **Plan my trip**, on top (10 Oct 2026): `startSteps` returns `plan`
  = something saved and nothing planned, because the planner works from SAVED places and says
  "Nothing saved to plan yet" on an empty journey. So Find first, then the row flips to Plan my trip.
  Phone: `/map?plan=1` opens the sheet (FullMapClient); week: `roam:open-plan` (WeekMap). Free, not a
  paid tier — his call after the growth lead's case: never gate the aha, charge per trip later, once
  about a third of sign-ups reach a filled trip.

## Clarity funnel events
- Clarity loads only after SessionRecorder reads the session, so anything sent at page mount found no `window.clarity` and was dropped (landing_view and the source tag, 10–13 Oct 2026). `lib/funnel` now queues on `window.__roamFunnel` and SessionRecorder calls `flushFunnel()` after `loadClarity`. Never pre-create a `window.clarity` stub yourself: `loadClarity` returns early if one exists and the script never loads.
- The landing page ChatGPT shipped 11 Oct (`ReleasedLandingPage`, HTML in `landingContent.js`) dropped every funnel call; restored 13 Oct. If the landing is replaced again, carry them over.

- **Leg icons follow the mode (10 Nov 2026, 6109980):** any surface that draws a card's icon or pin
  passes `iconSubType(card)` (lib/travel/leg), not `place.sub_type` — a drive leg is `directions_car`,
  a train `train`, via `leg_<mode>` keys in MATERIAL_ICONS. leg.test.ts fails if WeekBoard, PlanBoard,
  WeekMap, DayMap, FullMapClient or MapSidebar read `place.sub_type` for an icon directly.

- **A note can become any card (10 Nov 2026, 60f0503):** the note's type badge opens NoteTypePicker
  (lib/cards/noteKinds): pick a kind, search any Google place, bulk-import it, card keeps time/notes.
  `legCapable(card)` = transit place OR any place with `details.mode`, so a drive can end at a farm or a
  restaurant. Every leg check (isTravelLeg, iconSubType, the sheet's travel panel) goes through it.

## Ground and masthead (12 Nov 2026, supersedes the warm near-white)
Desktop ground is neutral grey `#F0F0F0` and the desktop masthead is solid ink `#1A1A2E` with white
type (Brennan picked both from live mock-ups of his Tuscany board). Controls on the bar use
`ON_BAR` / `ON_BAR_CAP` / `BAR_RULE` in DesktopMasthead; popups that open from it keep INK/CAPTION/RULE.
"Plan a journey" is a white button on the bar. The Plan board draws a faint dashed half-hour line
(`data-halfhour`). `src/lib/ui/ground.test.ts` fails if the CSS var, the Tailwind token and the
boards' own bg classes drift apart. #F5F4F1 still appears as TEXT on ink buttons elsewhere; that is fine.

## Travel strips on the Plan board (12 Nov 2026)
A travel leg (`isTravelLeg`) draws on WeekBoard as a strip, not a card: dashed left line and one
line, "🚗 9:40am My Tuscan Kitchen · 55 min" (leave time bold first; the length wraps away via
flex-wrap + a 16px clip when the column is narrow). Destinations go through `stripDest` (end of
"A → B", no brackets/commas; a stay reads by its short name, "Villa"). Legs back to back
(next starts ≤15 min after, `joinLegs`) draw as ONE strip from the first card; a click opens
`data-leg-menu` listing each leg, and picking one opens that card. Cards are never merged in
the data. Single strips keep drag/click via onBlockPointerDown; joined strips don't drag.

## Drive card: From / To, renameable, car vs transit times (12 Nov 2026)
Brennan asked for the From and To rows back (mock t05 had cut them). A leg's sheet shows `LegRoute`
(From and To, each with address and its own "change"; To's address is the directions button) and
the title is a TitleEditor writing `details.title` + `named: true` — any name wins in `legTitle`,
so the board strip and To row read `legDestTitle` (B of a named A → B, else the place). Changing To
imports the Google place and repoints `place_id` (`withTo`; no mode → drive). Times come from
`/api/travel/estimate` (Google Directions, both modes, find_cache "route|" keys shared with
getting-there, quota `legEstimate`), asked once per From/To pair and saved as `details.estimate`
(`readEstimate` checks the pair). `LegEstimateRow` pills set mode + end time in one write.

## Phone day as a flow (12 Nov 2026)
CardTimeline runs timed cards through `lib/day/dayFlow`: travel legs (back to back joined) draw as
one shaded `TravelLine` ("🚗🚆 Leave 8:00 AM → Florence · 1 h 25"; "Leave" only when nothing but
travel comes before), the stops after it sit under "In <dest>" (addresses drop the town via
`dropTown`), and after a leg home "Back at the villa". A tap expands the legs and sends
`roam:day-route`; DayMap (which no longer pins legs and, when every stop is >15 km from the stay,
frames just the stops) zooms out to the whole route. Day with no travel = unchanged.
Check phone screens in the phone viewer (`/dev/phone`, `scripts/phone-check.mjs`), never a narrow window.

## Guests get the week; the admin view; cruise days (17 Nov 2026)
- **No desktop Agenda / Map tabs for anyone.** A guest on a computer gets `WeekBoard readOnly` (and
  `WeekMap readOnly`): a press opens the card sheet read only; no drag, resize, naming, day menu,
  Start here, Find, Plan my trip, search, or notes calls. `tripHref`, the trip page and the day page
  send any member on a computer to `/plan`. Brennan: "we can't have this as the view for anyone".
- **Admin view** (`lib/adminView`, migration 017): `/admin` lists every journey (rpc `admin_journeys`,
  admin uid only). A row → `/admin/view/<id>` sets cookie `roam_admin_trip` (2 h); both Supabase
  clients send it as `x-roam-admin-trip`; SELECT-only policies open that one journey (trips, days,
  cards, places, trip_entry) to the admin account only. **Editing (18 Nov 2026, migration 019):** the
  admin may change the plan (cards/days insert-update-delete, trips/places/trip_entry update), same double
  scope. `getTripAccess` returns "admin": the week, day and map are editable; Budget and Settings redirect.
  A place the admin adds is owned by the admin, so `owner_view_trip_places` lets a journey's owner read every
  place its cards point at. adminView.test pins 019's tables. No attachments, documents, budgets or members. Banner + `/admin/exit`. Enter
  and exit with full page loads (plain `<a>`): the browser client reads the cookie once per load.
  The page is a table (`components/admin/AdminTable`, rules in `lib/adminJourneys`, rpc reshaped in
  migration 018): search + All/Upcoming/Under way/Past first (no page title, his call), then Journey ·
  Country (last part of the destination) · Owner · Dates (+ "in 3 days"/"under way"/"past" tag) · Last
  active · Planned · Saved · Guests. Every heading sorts, a second click flips; default last active,
  newest first. "Last active" = newest card created/archived (cards have no updated_at).
- **Notes on the week lead with a glyph** (`edit_note`, as the phone's tile), not glyphless (17 Nov 2026).
- **Plan my trip skips days on a ship** (`lib/plan/cruiseDays`): first to last ship marker (a Port
  card, a cruise terminal / boarding / disembark card, an "At sea" note). Planner only; by hand,
  anything goes on any day (his ruling).
- **Ship time is pale blue on the week** (`SHIP_BLUE` #DCEAF3, `shipSpans` in lib/plan/cruiseDays): grey
  stays the background and means nothing (Brennan: "if I'm in Italy and it's grey, am I on the water?").
  Sea day = all day; port day = the day less docks→all aboard; boarding day from the boarding card's
  time (5pm if none); a "disembark" card ends it. The old white "hours ashore" band is gone. Two doors
  for a hand-built cruise: naming a day "Day at sea" counts as a ship marker, and a town visited for
  the day (`lib/cards/portHint`) shows "Is this a port of call? Mark it as a port" in its card sheet.
- **The week board is white** (same day, his option B): `WeekBoard` root and hours gutter are `bg-white`,
  so white = an ordinary day and blue = on a ship. The rest of the desktop ground stays #F0F0F0.
  ground.test.ts pins both.
- **Cards on the week are tinted by kind** (option B, same day): `blockTint` = the kind's PIN_COLORS
  mixed with white (activities 16%, others 11%, 5 points lighter at 3 h+), `blockEdge` 28%; solid, so a
  card on ship blue keeps its colour. Ship time is pale `SHIP_BLUE` #EAF2FB, no edge (a left edge per
  day lined up as stripes and was dropped). A ship stretch of 2 h+ carries a quiet label top left (moved from the right: everything on the board reads from the left)
  (`data-ship-label`, ship glyph + "On board", or "At sea" for a whole day) in `SHIP_INK` #4A6F9E. The bottom grab bar shows only on hover. Mocked on the real board first
  (a temporary `/dev/cruise-mock`, not committed).

## The week fits the whole day (18 Nov 2026)
The grid is always 7 am to midnight (his call: no "ends at your latest plan" rule). WeekBoard measures the room
under the day headers and sizes the hours with `fitPxPerHour` (lib/week/layout): 48px on a tall screen, 38 on a
1366×768 laptop, never under 28 (then it scrolls). Every px maths reads the `pph` state, never `PX_PER_HOUR`;
`placeBlocks`/`minutesAtY`/`gridHeight` take it as an argument. The 7 am label sits under its line (it was half
hidden under the headers).

## Flights: connections and the boarding pass (19 Nov 2026)
- **Connections are worked out, never typed** (TripIt / Google Flights rule, his approved mock): `lib/week/flightTime`
  `flightTrips` joins flights when the next leaves from the airport the last landed at (`airportKey`: code, else
  name) within `LAYOVER_MAX` 24 h; longer is a stopover, two trips. Each flight stays its own card. The week draws
  one band first takeoff → last landing ("In the air · to Pisa · via Frankfurt") with the layover hatched over it
  (`layoverBands`); a card finds its neighbours with `connectionsOf`.
- **Airport clocks** live in `lib/flights/airportZones` (zone → codes, busiest airports + every one on his journeys).
  `flightLength` gives the real length and landing day; an unlisted airport shows NO length, never a guess. Add codes
  there when a journey flies somewhere new. The week still draws each card on its own city's clock.
- **Every one-card flight uses the airports' clocks (30 Nov 2026, Japan):** flightsInAir ends the band on the day
  `flightLength` says it lands (1:00 PM YYZ → 4:35 PM HND = next day), not just flights home. cardTimes puts a
  departure-first card that lands on a later day at its takeoff, not at its landing time on the takeoff day.
- **The boarding pass** (`components/cards/FlightPass`, `lib/flights/pass`): a flight card whose details name both
  `origin_airport` and `arriving_at` (`isPassFlight`) has no photo/rating/heart/website/call/link pin and no type pill
  (Change type is in the ⋯); FlightArrivalDetail with `pass` keeps only the aircraft. "Land in Sydney" (no airports)
  and the landing card of a two-card flight keep the place layout. Hosts pass `onOpenCard` and key the sheet by card id
  so the layover row can open the other flight.
- **The rental voucher** (`components/cards/CarVoucher`, `lib/cars/voucher`, 19 Nov 2026): a `car_rental` card shows
  pick-up → drop-off side by side; the pair is the pick-up (holds `details.drop_off`, `drop_off_location`, the price)
  and the "Return the rental…" card on that day, same desk. Lines: `car_class`, `pickup_instructions`, `fuel_policy`
  (the reader returns them) and `company` (from the booking title). An unbooked rental placeholder on the booking's
  day takes the booking and moves to the booked desk (`fillPlaceholder`). Tuscany's van uses a hand-made place
  "Pisa Airport car rental" (no Google listing for the shared rental building; the trip's airport place is a flight
  stop and bulk-import would reuse it).
- **Dates on the pass/voucher are spelled by hand** (`passDate`): ICU writes "Sept".
- **Editing one card never rewrites another** (`lib/places/sharedPlace`, 19 Nov 2026): a card's name and kind live
  on its place, and a place carries several cards (saved pin + scheduled copies; a hotel's check-in/out). Renaming
  a shared place's card stores the name on the card (`details.title` + `named`); retyping forks only a booking's
  place (`isBookingPlace`: hotel, car_rental, port), every other retype reaches all copies. Cause: in Sep 2026 a
  "Dinner at the villa" card renamed/retyped Villa Zambaldi into a restaurant and the stay vanished.
- **Departure day on the week**: every flight gets hatched airport time before takeoff; a flight card draws as its
  takeoff block (the grey band carries the air time); a flight landing at your home airport stays on the trip's
  clock with its true length and is labelled "lands Toronto 9:30 PM · home ~11:00 PM (Toronto time)"
  (`flightTime` `landsHome`, `zoneCity`). The week measures home drives itself (`HomeLeg.measureHomeDrive`,
  traffic for that weekday/hour, `details.home_drive.traffic`), so no card has to be opened.
- **One type picker**: `TypeSheet` everywhere (card, note with a "Just a note" chip, map popup). A note keeps the
  exact kind in `details.kind_type`/`kind_sub` (`noteDefaults` files the place as it).
- **The week drops a card's `archived` rows**: when auditing a day by SQL, filter `not archived` or you will count
  cards the app never shows (I told him 4 Sep had 14 cards; it had 2).

## Help goes to Featurebase (24 Nov 2026, his call: stop building support ourselves)
Workspace roam1.featurebase.app; app id in `lib/help/messenger` (public). `HelpHost` asks `/api/help/identity` for a
signed HS256 token (`lib/help/featurebaseJwt`, secret `FEATUREBASE_JWT_SECRET` in Vercel) and boots the messenger with
its floating button hidden. While the secret is unset the route returns `jwt: null` and Help is Roam's own chat below,
unchanged: that is the fallback, do not delete it until Featurebase has run for a while. With the messenger running,
"Message us" opens it directly, the Help sheet shows one Message us button plus the Walkthroughs and videos rows, and
Featurebase's unread count drives `HelpDot`. Do not add features to the home-built chat or `/admin/feedback`.
## Help: one conversation per JOURNEY (24 Nov 2026, changed the same day)
He tried one-per-person and rejected it: a note about Paris showed in every journey's Help. Now `help_messages.trip_id`
(migration 023, `on delete set null`) makes a thread per journey plus one outside any journey; `threadOf` in
`lib/help/message` sends a journey the person can no longer open to the general thread. `GET /api/help?trip=` returns
that thread plus `elsewhere` (unread replies in other threads): each is a row in the sheet that opens that thread
in place. `/api/help/read` takes the reply ids on screen, so a reply in another thread keeps its dot. The inbox is one
row per person AND journey; a reply carries `tripId`. His door to the inbox is `components/help/AdminDoor` (avatar
menu, and Profile on a phone), with the count of waiting threads; nobody else sees it. `VideosSheet` takes `onBack`
when opened from Help: the arrow returns to Help with the draft kept, X closes everything.
The rest of this section still holds.
## Help: one conversation per person (24 Nov 2026)
⋯ → Help (one tile; Videos and Walkthrough are rows inside it, so the menu is five tiles), avatar → Message us,
Profile → Message us, "Tell us" on the crash page (`/trips?help=1`). `components/help/HelpSheet`; pure rules in
`lib/help/message`. Table `help_messages` (migration 022) has RLS on and NO policies: only `api/help` (service role,
pinned to the signed-in id) touches it. Brennan answers at `/admin/feedback`; a reply lights `HelpDot`, no email to
the user (no sending domain). His alert goes to `HELP_ALERT_EMAIL` (Vercel; unset = no alert, and no address in code).
The limit refuses when it cannot count, unlike `underQuota`. Share-link tokens are stripped by `safeScreen`.
Pictures: redrawn as JPEG on the device (drops location), private bucket `help-pictures`. Each message tags the
Clarity recording (`feedback` = RM-XXXXXX). Delete account removes the rows and pictures by name.
Apply migration 022 BEFORE the push: until it exists, Help says "Couldn't load your messages".
No grey helper text in this sheet, no "what's sent" link (his ruling); the privacy page carries it.

## Journeys: booking marks on the photo (25 Nov 2026)
- Each upcoming journey the signed-in person OWNS shows three marks in the photo's corner: flight, hotel, car (`ui/BookingMarks`, Google Material Symbols as inline paths, no icon font). Booked = near-white with a small green tick; still to book = faint; "Not needed" = no mark. `lib/booking/marks` `tripMarks` reads `checklistRows`, so the card and the Bookings sheet cannot disagree.
- One link for all three, never nested in the card's link, to `/trips/{id}/plan?bookings=1`; `WeekBoard` opens Bookings once and drops the flag. A click never ticks anything.
- His rulings on the way here (seven mocks): hero photos, a map panel, white strips under the photo, pills with words and white discs were all too busy or "too aggressive"; he wanted the page left as it is plus this one thing. Use the icons everyone knows (he rejected a hand-drawn bed and a building for stays). Do not re-propose a Journeys redesign.
- `trips/page.tsx` `loadBookingMarks`: nearest 6 owned upcoming journeys, two queries each, any failure = no marks. Not for guests, not for the Example. (On the phone too since the Map button build, below.)

## Journeys: NO map, and the booking marks sit beside the name (25 Nov 2026, final)
- A map of every journey was built twice the same day and removed twice. First beside the list with a draggable seam (645d5db): the drag was "kind of a little clunky" and the list was squeezed. Then behind a Map button on phone and computer (3e2589f): on his phone it "really doesn't look great" (tiny dots, no names, half ocean, a list that repeats Past journeys), and then "take the map off the phone and off the computer as well. It's just too much. It doesn't work." Do NOT bring a Journeys map back in any form, and do not propose a Journeys redesign: he asked "do we need to redesign the page" and the answer he accepted was no. (9 Dec 2026: he asked for a world map of where he has been and where he is going. It is its own screen, /world, opened by a globe, and is not part of the Journeys page. See "World map".)
- What stayed is the one thing he liked from the first mock: the booking marks (flight, hotel, car). WHERE, final (25 Nov 2026, after bottom-right, top-left with the old icons, and beside the name all shipped or were mocked): the photo's TOP LEFT, "on the same line as the three dots on the far right". `BookingMarks` is the same box as the ⋯ button (`top-1 h-9`), mirrored left, on a phone and a computer alike. Bottom-right collides with the dates line on a phone; beside the name competed with the name.
- Because the marks are a link, the caption is no longer inside the card's link: it lies OVER it (`pointer-events-none`, the marks `pointer-events-auto`) and the card link carries an `aria-label`. Keep it that way: a link inside a link is invalid HTML.
- Computer: the marks open `/trips/{id}/plan?bookings=1`. Phone: `/trips/{id}/days/{day}?bookings=1`, read once by `DayViewClient` (`takeBookingsFlag`). No day to open: marks without a link.
- A lesson from the map that still holds: Mapbox will not zoom out past the world filling the map's HEIGHT, so a tall phone map can never show the whole world.
- Local-only phone viewer screen `mapj` (the Journeys list with marks; never committed).
- How booked is drawn, after four tries on 25 Nov 2026: a tick in a green dot "competed with the name of the trip"; a plain green dot was "pretty bad. It's just a green dot"; a tick beside each icon was "too wide"; green icons he thought "the worst" (I had recommended them; he was right, green on Tuscany's hills is hard to read). FINAL: booked is the FILLED Material Symbol in white, not booked is the OUTLINE, faint (15px). No dot, no tick, no green. Do not re-open this.

## Travel from the week's empty hour, and Drive / Train on a note (25 Nov 2026)
- His report: on a computer a drive took four steps (type in "What's the plan?", Enter, open the note, re-type it) and the picker had no "Drive". The phone had solved it on 14 Nov (Add a place → Travel → `AddTravelSheet`); the week just never opened it.
- `plan/WeekTravelRow`: the phone's Travel row, word for word, under the week's empty-hour box while the box is EMPTY (typing a name hands the spot to `HourSuggestList`). It opens the same `AddTravelSheet` for the day clicked, with `leaveAt` = the hour clicked (the sheet otherwise works the leave time back from the day's stops). `onMouseDown` is prevented on the row: a blur would run the box's "make a note" first.
- `TypeSheet` `travel` prop (notes only): Logistics shows **Drive** and **Train** where a place's picker says Transit; the pick writes `details.kind` drive/train + `kind_type` logistics / `kind_sub` transit, so the note then asks "Where to?" as before. A card with a real place still says Transit (its mode is picked on the card's travel panel).
- Not done: `AddTravelSheet` opens on the week as the same bottom sheet as on the phone, not docked beside the map as the mock drew it.

## The simpler travel card, and the Journeys corners swapped (25 Nov 2026, late)
- Journey card corners, FINAL after one more swap from his mock ("Build and swap"): the ⋯ is top LEFT (`left-1`, its menu `left-2`), the booking marks are top RIGHT (`right-[9px]`), same line. The Example badge moved to the right (it has no marks). This supersedes "top left" in the two sections above.
- A travel leg's card (`CardBottomSheet`, `legCard`): the two stops are the heading (`LegRoute rows heading`, in the header), then ONE line "1:30 PM – 2:30 PM · 1 h drive" (`leg-length` is now the small span on that line; no big length, no "A → B" title; only a name he typed without an arrow shows, small, above the stops).
- Directions: the button says just "Waze" or "Google Maps" (never "Start in …"), and a link under it, "or Google Maps", opens the other app once without changing his remembered app. The ⋯ has no "Directions in …" row on a leg (place cards keep it).
- A drive has no Add details (notes, checklist, Recommended by: "not required on a card like this"); a train, bus or ferry keeps it for its ticket. Delete card is at the BOTTOM of a leg like every other card (it sat in the ⋯ for two days; 27 Nov he asked for it back). Rename is in the ⋯, on the phone too.
- A leg whose times say 1 h while the car pill says 30 min is not a bug: the times are his, the pill is Google's estimate, and a tap on the pill moves the end time. Do not "fix" his times.

## The week's empty hour asks what it is; journey card corners, final (26 Nov 2026)
- Journey card corners, FINAL: booking marks top LEFT (`left-[9px]`), the ⋯ top RIGHT (`right-1`), phone and computer alike. They were swapped right on the evening of 25 Nov and put back on the 26th at his ask. Do not swap them again unasked. This supersedes the "corners swapped" line in the section above.
- A click on an empty hour of the week (`WeekBoard.onColumnClick`) opens `plan/WeekHourMenu`: Activity, Food, Logistics, Travel, then a quiet Note. His order of thought: which hour, then what kind of thing, then the card for that kind. He rejected, in order: a tall menu of saved places, Food/Activity/Travel/Flight chips (mixed levels: Travel and Flight are kinds of Logistics), and the phone's Add a place list under the box ("really bad").
- Activity / Food / Logistics: `scheduleCardOnDay` with `details: { kind }`, no place, at that hour, then the EXISTING card opens (`setSelectedCard`). No new screen. He caught a mock that drew a new card: show the real card, never a sketch of it.
- That blank card (`CardBottomSheet`, `startedBlank`): the title is an input whose placeholder is "What's the plan?" ("Name it" was rejected); "Where? Add a place" as before; and under it ONE line, "Don't know the place yet? Pick what kind it is" (`blank-kind-link`), which opens the same type picker the pill opens. A row of kind chips on the card was built and rejected on 27 Nov: he prefers the picker screen. The line shows only on a card opened blank, until a kind is picked.
- A place-less Activity or Food card with `kind_type`/`kind_sub` now renders that sub-kind's details (`typedKey`); before, every typed Food was a restaurant and every Activity an Explore.
- A card the menu made and nobody filled in is deleted when its card closes (`freshRef`, `lib/cards/noteKinds.isBlankTyped`: no place, name, sub-kind or note). Travel opens `AddTravelSheet` as before; Note is the old "What's the plan?" box, place suggestions included. `WeekTravelRow` is gone.
- A card fresh from the hour menu opens with "What kind of card?" already up (`askKind` from `WeekBoard`, 27 Nov 2026: "otherwise a user would need to click on the food drop down again"). ✕ on the picker leaves the plain card for someone who knows the place. The same card opened any other way does not ask.
- The phone's "Add to this day" (`plan/CreateCardSheet`, 26 Nov 2026) asks the same kinds as the week's hour menu: Activity, Food, Logistics rows above Travel (`add-kind-rows`, shown only when the host passes `onKindCard`; the Plan list does not). A tap makes a blank card of that kind; `DayViewClient.handleKindCard` closes the add sheet and opens the card with `askKind`; one closed still blank is removed (`dropIfBlank`, `isBlankTyped`). He rejected a "No place yet" row first: "the whole premise of there being a place or not is kind of weird and presumptuous". Never frame an add flow around whether a place exists.
- The ⋯ on a journey card always shows, on a computer too (26 Nov 2026, his ask); it was hover-reveal there.

## Profile on the phone (26 Nov 2026)
- `ProfileClient` on a phone: the four facts one a row (label left, value right), a tap on them edits; no heading, no Edit link, and NO "only you see your home address" line (he found it "distracting and annoying"). The computer keeps its grid.
- `ProfileForm` on a phone: Help is the "?" in the overlay header (`profile-help`), not a row; How Roam works left Profile and is a row in `HelpSheet`; Sign out is an outlined button; Delete account is small and last and MUST stay reachable from Profile (privacy law, Google review, /privacy says so); his Feedback inbox link sits small beside it.
- Help facts, checked in code after he corrected me: `openHelp()` (Profile, avatar menu) opens the Featurebase messenger's message list directly, questions only. The sheet with Walkthroughs and How-to videos is the journey menu's Help tile. `help_messages` is only the FALLBACK chat (messenger off); never count usage from it.

## Profile on a computer (26 Nov 2026)
- The computer's Profile is the WINDOW the photo menu opens (`ProfileForm variant="overlay"`), not the bare `/profile` page, which nobody reaches on a computer. Open the window before proposing anything: a mock of `/profile` was rejected ("it still needs to be a window the way it is now").
- His ruling: "the phone view is basically what we should use for desktop". The window keeps its ✕ and "?" (Help chat) and shows the phone's body: four rows that edit on a click, Sign out as a button, Feedback inbox and Delete account small and last. The "Travel profile" heading, Edit link, three-column box and "only you see this" are gone at every width. `profile-list` is no longer `md:hidden`, so Delete account is on Profile on a computer too.

## Plan a journey button, and Journeys on a computer left alone (26 Nov 2026)
- The masthead's Plan a journey is an outlined pill with the "+" in a white badge, same spot. He picked it from three shown on the live bar; amber was "terrible", a white pill passed over.
- Six Journeys redesigns were mocked and rejected the same day (button above the cards, a right-hand column, a white Past/Archived panel, Your year as the big panel, his own map-plus-scrolling-table idea, one centred column): "these are all worse". With two upcoming journeys a wide layout looks empty. Do not re-propose a Journeys layout; ask him for a page he likes first.

## Phone "Add to this day": nothing under Travel; no keyboard over the kind picker (26 Nov 2026)
- On the phone day's sheet (`CreateCardSheet` with `onKindCard`, `kindHost`) the saved-place chips and the "saved on your map" lists are gone while the search box is empty: "It already says Activity, Food, Logistics, Travel. You don't need Food, Activity, Logistics underneath it again with all the saved stuff on the map. It's too much." Typing in the box brings saved matches back; that is the door. The Plan list's sheet (no kind rows) keeps its saved list.
- A card that opens with "What kind of card?" already up (`askKind`) does not autofocus "What's the plan?" (`askedKindAtOpen`): on his phone the keyboard covered the picker. Opened any other way, the blank card still focuses the name.
- The Add sheet holds full height (`h-[80dvh]`, `searchHeld`) from the first tap on its search box until it closes (26 Nov 2026). Sized to its results, the bottom-anchored sheet grew and shrank with each letter and the box rode up and down under his thumb. He asked whether to drop the search; it stays, as the only door to saved places and Google on that sheet.
- Help has no "How Roam works" row (26 Nov 2026): "It's outdated, you need to remove that." Do not add the written guide back to Help or Profile.
- Later the same day the phone's Add to this day lost its search box entirely (`create-search` not rendered when `kindHost`). Holding the height did not save it: with the keyboard up one result showed. His call: "do you even need a search at this point? Why don't you just link it and use that functionality instead?" The card a kind row opens finds the place: "Where? Add a place" (`NoteTypePicker` → `PlaceSearch`, Google) and its pin (`LinkPlaceSheet`, saved places). The Plan list's sheet keeps its box and the height hold. Do not put a search box back on the phone's Add sheet.

## Bookings upload (27 Nov 2026)
- Upload never closes Bookings before the picker: hosts pass `reading`/`readingLabel` to DocumentsSheet and `onOpen: () => setShowDocs(false)` to useBookingUpload, so Bookings says "Reading your booking…" and closes only when the check-and-add sheet opens. Keep it that way in any new host.
- An uploaded confirmation's file is kept: FileRef carries `blob`, and ConfirmationPreviewSheet calls lib/booking/attachFile to store it once at `<trip>/bookings/<docId>-<name>` and add a card_attachments row per card it made. DocumentsSheet lists each file once (`listedOnce`).

## Flight cards: everyone on one card (27 Nov 2026, approved mock)
- One flight = one card. `details.travellers` lists everyone (lib/flights/travellers); the card's top-level seat/confirmation/notes ARE traveller 0, so existing readers are unchanged. On the phone the pass swipes per person (FlightPasses); only the passes move, the rest of the card stays.
- Swiped to person i>0, saveDetails routes seat/confirmation/notes to that person (withPersonField) and the detail section shows viewFor(i).
- Uploads join: a flight with the same number, day and origin (sameFlight) in the same upload or already on the day becomes another traveller (joinFlight, price added once, same currency only). The reader returns `passengers` [{name, seat}] for a family on one confirmation.
- Boarding pass per person: stored in card-attachments at `<trip>/<card>/pass-…`, named on the traveller. The empty row is slim (h-10), his ask; the full-screen viewer swipes too.
- The simpler flight card (27 Nov 2026, approved mock): the whole card scrolls (sheet overflow-y-auto when passOn; useSheetDrag reads dragScrollRef), the airport/home box is one line that opens (HomeLegRows `home-fold`), the name is the strip's Traveller column, Terminal sits under the departure time with an upright "Add", dots only, no Booked chip, and Add a connecting flight + Delete card live in the ⋯. Delete in the ⋯ is for FLIGHT cards only: on travel legs he asked for it back at the bottom.
- flightNumberLabel: never split a number with no letters ("19 93" bug); a known airline adds its code ("AA 1993").

## Flights against the hotel's hours (27 Nov 2026, simple version approved)
- lib/stays/flightGap `stayGaps`: landing 3 h+ before check-in on the check-in day, or leaving for the airport (takeoff minus 3 h) 2 h+ after check-out. No check-out time = 11 AM; no check-in time = nothing said. Flight moments come from flightsInAir, so two-card, overnight and doubled flights count once.
- Hotel card: an orange line under Check-in / Check-out with what to ask ("Ask for early check-in, or leave your bags."). Day list: the line REPLACES the grey address line ("You land 3 h early" on the hotel, "Late check-out?" on the flight home), two lines per row as always; the longer wording was cut off by the Booked badge at 375 px.
- He rejected a tappable version with a sheet (Ask the hotel / Add a bag drop / Sorted): "too fancy… way more complexity". Do not re-propose it.

## Bookings: only Booked cards tick a row; the circle is a checkbox (28 Nov 2026, mock approved)
- lib/booking/checklist: a flight, hotel or car card on the days ticks its row only when `confirmed` (marked Booked, or uploaded). A placeholder says "Planned for 24 Aug and 5 Sep · not booked" / "Villa X planned · not booked". Tuscany read "Everything's booked" with nothing booked: "It says everything's booked but nothing's booked".
- A night spent on a flight (flightsInAir crossing midnight) needs no stay, so Tuscany's villa covers "11 nights" and Stays ticks.
- `CheckRow.auto` = what the cards alone say. The circle (`to-book-<key>-tick`, role checkbox) toggles: untick a row its cards tick → saves "open"; tick it again → clears. No cost prompt from the circle (it opened the keyboard); long press / right click opens the old menu (Not needed, What did it cost?, files). A hand-ticked row shows its cards' dates, not "Marked booked".
- Card selects feeding checklistRows must include `confirmed` (ToBookSection, trips page, eve-of-departure toast all do).
- Flight card, one pass at a time (28 Nov 2026): each pass is the track's full width with a 20 px gap (PASS_GAP), so the next person's pass does not peek: "visually it looks weird… you can still tell you can swipe". The dots and the ‹ › arrows switch on the computer.

## Phone day: List / Day switch (28 Nov 2026, clickable mock approved)
- The September and November rulings ("the phone day stays a LIST", hour grid shelved) are superseded: he named it ("we need to see the day view you'd see in Outlook"). Mock: https://claude.ai/artifact/LbFYCDN84q6wCu3xMMHhHL.
- `components/day/DayGrid` + `lib/day/dayGrid` (layoutDay/gridSpan): hours down the side, 40 px an hour, dashed half-hour lines, blocks as tall as they last (stored times: a flight runs takeoff → landing; min 30 min), overlaps in columns, pin number before the name, booked = solid #F1F0EC, not booked = white outlined (Outlook's tentative). Empty time shows nothing: no "free" labels. Untimed cards stay listed under the grid.
- The switch is the header button where search was (`day-view-toggle`): one press, the icon IS the current view (list glyph / day glyph), no highlight, no menu, no toast — each of those was rejected. Choice kept per device (`roam.dayView`). Search moved into the ⋯ menu ("I don't think anyone is going to use that magnifying glass"). A three-finger swipe was considered and rejected (iOS uses it for undo).
- Day view round 2 (28 Nov 2026, same day, after his phone screenshots): "super cluttered" → the Outlook/Google look: filled blocks, NO outlines (unbooked = pale #F3F2EE, booked = #E7E5DE + slim left bar), 12 px text, address only on blocks ≥ 90 min, travel legs joined as in the list and drawn as a slim dashed strip ("Leave for Florence · drive + train"). He kept the icon AND the pin number on every block. The grid always spans 7 AM–11 PM (stretched for earlier/later cards) — "How come it's not showing a full day?" — and every hour/half-hour line sits exactly on its time (the hour line used to sit 8 px low, centred in its label's row).
- Day view round 3 (28 Nov 2026, mock version 11 approved): press and hold a block (380 ms), drag, let go → it moves in 15-minute steps (`lib/day/dayGrid` movedTimes/canMove), saved through DayViewClient's `handleTimeSave` so the toast is "David now 11:00 AM – 12:15 PM · Undo". Flights and overnight cards don't lift. While a block is lifted a non-passive touchmove stops the page scrolling; a finger that moves > 8 px before the hold is a scroll. A tap on empty time opens the REGULAR Add sheet (CreateCardSheet via onGapTap) at that quarter hour, 1 h long — "should be the same one we've been using for everything else. Don't create a new one."
- ONE travel card holds every leg (28 Nov 2026, mocks v12–v15; "this should be one card", "We already have a travel card"). The existing leg card, not a new design: `details.legs` (lib/travel/ways: mode, from, to, `at` minutes after the card start, `mins`) draws a stop per place with each leg on the line between (LegRoute `legs`), and the time row is the whole trip. Legs hang off the card start, so a drag or new time moves them all. A run still made of separate leg cards (dayFlow joins them as "Leave for Florence") opens as the FIRST card with `run` and shows every leg; picking a way joins the run: the first card takes the last card's place and all notes, the others are archived, the day toast "One travel card now" has Undo. No in-between list or second card (TravelSheet was tried and removed the same day: "you click on one, then it opens another… way too complicated").
- Ways to go (Rome2Rio / Google Maps pattern, mock v15): /api/travel/estimate returns `ways` — drive, transit (Google transit steps with timetabled departures → legs; walks ≥ 5 min are legs), and mix = drive to a station + train, which NO service plans, built from Places Nearby `train_station` (2 nearest, 1.5 km < d < 60% of the trip, trips ≥ 15 km) + driving + transit, 10 min to park. Mix is offered only when it beats transit and is under 2× the drive. Transit cache keys are `…|v2` (the old cached routes had no departure times). Checked against Google 28 Nov 2026: Villa Zambaldi → Florence = drive 88 min, transit 132 (bus+bus+tram), drive to Lucca 13 + train 86 → mix offered. Changing From/To or picking a mode by hand clears `legs`/`way`.
- Google's transit can carry bad timetable data (28 Nov 2026, live check: "bus Lucca 8:35 → Pontedera 8:40", 22 km in 5 min). lib/plan/gettingThere `routeFrom` takes the first of Google's alternatives (estimate asks `alternatives=true`, cache `|v3`) with no ride faster than 110 km/h by road or 250 km/h by rail (`impossibleRide`). Tram/metro are their own modes (Tram, Metro); a train never shows Google's category code ("REG"); bus/tram/metro keep their line number ("Bus 53").

## The Roam connector (MCP) — Claude plans trips in Roam (28 Nov 2026)
- He asked for "an MCP connector so that [Claude] could log in and use my app … plan an entire trip … the same kind of stuff I can do from here". `/api/mcp` is an MCP server (Streamable HTTP, stateless, JSON responses; `src/app/api/mcp/route.ts`), tools in `src/lib/mcp/tools.ts`.
- Sign-in is OAuth 2.1 + PKCE + dynamic client registration (what claude.ai custom connectors speak): `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/api/oauth/register`, `/oauth/authorize` (the "Let Claude plan your trips?" page; signed out → sign in and back via the `auth_redirect_next` cookie, which `lib/auth-actions` `connectorPending` keeps from being overwritten by the front door's "/trips"), `/api/oauth/token`. Tables `mcp_clients`, `mcp_codes`, `mcp_tokens` (migration 024), hashes only, service role only. Access 24 h, refresh 90 days, rotated. The middleware lets these paths through; they check the token themselves.
- The tools use the SERVICE ROLE, so every tool must call `ownTrip`/`ownCard` first (trips.user_id = the token's user). `tools.test.ts` "sees only your own trips" goes red if that check is removed. Remove = archive. No quota guard (it needs a user client); add_places caps at 25 per call.
- Writes match the app's shapes: places via `lib/places/importPlace` (shared with /api/places/bulk-import), hotel = one card on check-in day with `details.check_out`, flight = flight_arrival card at the arrival airport with origin_airport/arriving_at/departure_time/arrival_time, car = car_rental with drop_off, note = no place (`interested` when undated), travel = ONE leg card with `details.legs` from `lib/travel/waysLookup` (shared with /api/travel/estimate).
- Tested 28 Nov 2026 end to end on the local server with his account: created a Lisbon trip, flight, hotel, places, transit to Sintra, note, day title, update and remove, read back with get_trip.
- Phone Day view, before a flight (28 Nov 2026, "you can't see the drive … that you see on the desktop"): DayGrid `strips` draw the desktop week's `homeBands` — "At the airport · 2 h before" (3 h international, `airport_early_min` wins) on every flight, and "🚗 Leave home 12:15 PM" on a flight from your home airport once `home_drive` is saved. DayViewClient measures and saves the drive the way WeekBoard does. The grid starts early enough to show them.
- Connector budget (28 Nov 2026, Muse's Montreal trip read $0 with every price in the notes): `set_budget` writes trip_budgets.assumptions (flightPerPerson, nightlyRate, carDayRate/carEnabled, groceries, meals, contingency) in home currency with a `basis` line each; `cost`/`cost_per`/`currency` on add_places and update_card write details.budget; `paid_total` writes details.paid_total + paid_currency (lib/budget/booked).
- Phone Day view flights (28 Nov 2026, "the phone view [doesn't have] the shaded in the air time like the desktop"): DayGrid `air` draws the week's `flightBands` — a grey "✈ In the air · to YUL" band takeoff → landing (tap opens the flight) — and the flight card moves to its landing for 30 min (cardTimes), as the week chips it. The day page loads the trip's flight cards (`flightCards`) so yesterday's red-eye is in the air this morning.
- Connector, the planner's feedback (28 Nov 2026): add_travel takes your own `mode` + `minutes` when Google has no route (Google has no rail timetables in Japan); creates get the app's lengths when end_time is missing (lib/week/arrange durationFor) and add_note takes end_time; tools return `warnings` (closed / opens late / closes early via getOpeningHoursConflict, and overlaps); update_card `date: null` sends a card back to the map, `place_query` makes a note into its real place, `confirmation` saves the booking number; get_trip lists `duplicates`; `get_budget` returns the Budget page's lines and total (loadEstimate + compute); add_flight stretches the trip by up to two days for a flight outside its dates. The server instructions tell the caller: real places via add_places, never notes; prices on cards and set_budget, never only notes.
- Connector, second feedback round (28 Nov 2026): get_trip's map ideas are `map_places` (card ids included; a card sent back with update_card `date: null` shows there). update_trip clears day_id on ARCHIVED cards before deleting days outside the new range — an archived card still points at its day and the foreign key silently blocked the delete (the Japan trip kept an empty Apr 1 after its test flight was removed). Phone Day view hour column RAIL 42 (was 52) so "10 AM" lines up with the map's edge.
- Budget Excursions count any card WITH a price, not only activity places (28 Nov 2026 feedback: Muse's Snow School notes and Aquaclub, filed under logistics, had prices the budget never read — Montreal Excursions $145 → $2,833). lib/budget/load OWN_LINE (hotel, flights, car, transit, port) keeps those on their own lines; unpriced cards still count as "no cost yet" only when they are activities. get_trip shows cost / cost_per / currency / paid_total / confirmation; update_card `cost: null` clears.
- No search on the phone (28 Nov 2026, "do we even need it at this point?"): gone from AppHeader (Journeys, Profile), the map and week JourneyHeader, and the day's ⋯ menu. Desktop keeps the masthead ⌕, "/" and Ctrl/⌘-K (GlobalSearch is still mounted).
- Connector add_places refuses a place already in the trip and names the existing card (`existing_card_id`), like the app's "already in your journey"; `again: true` adds a second visit.

## Booking deadlines (29 Nov 2026, mock approved: https://claude.ai/artifact/FseMW2PVdPKcThJjm5yEe1)
- `trip_deadlines` (migration 025): title, `due_at` (the moment), `time_zone` (IANA, the seller's: "10:00 AM Tokyo"), optional `card_id`, `done_at`. Done = ticked OR its card is `confirmed` (lib/deadlines isDone) — booking the card ticks it, nobody keeps a second list.
- Shown: "Book by" at the top of the Bookings sheet (components/plan/BookBySection, inside ToBookSection), each in its city's time and yours ("10:00 AM Tokyo · Thu 8:00 PM your time"); the Journeys card's reminder over the photo for the next one in its last two weeks (TripCard DueReminder, worked out in the browser so "tonight" is yours); the card's own line in its sheet until it is booked. A linked row opens its card via `/trips/<id>/days/<day>?card=<card>` (DayViewClient reads `?card=`).
- "Put these in the calendar": one private link per person (`calendar_feeds.token`), `/api/calendar/<token>.ics` (public path; service role; that person's open deadlines only), 30-min events in UTC with a 15-min alert. Google via calendar.google.com/calendar/render?cid=webcal://…, Apple/Outlook via webcal://. Labels only, no explaining second lines (his ruling).
- Connector: add_deadline (date + time + time_zone → zonedToUtc), list_deadlines, update_deadline (done, retime, relink, remove); get_trip includes deadlines. A hand-added deadline in the app is in your own time zone.

## Scale fixes before strangers arrive (29 Nov 2026 brief)
- **CI**: a component test that renders a child with its own data loading must mock that child (ToBookSection.test mocks BookBySection, which calls getAuthUser → auth.getClaims the fake client lacks). Vitest's "Unhandled Rejection" fails the run even when every test passes, so read the exit code, never just the "Tests N passed" line.
- **Activity log + undo** (migration 026): trigger `log_trip_activity` on cards, days, trip_deadlines writes `trip_activity` (before/after rows, action create/update/remove/restore/delete, source app/mcp/system). The connector tags its writes with request headers (`createAdminClient({ "x-roam-source": "mcp", "x-roam-actor", "x-roam-client" })` in api/mcp/route) which the trigger reads from `request.headers`. The trigger swallows its own errors: logging never blocks an edit. Connector tools: `restore_card` (unarchive, or rebuild a hard-deleted card from the last `delete` log row; a gone day → back to the map) and `list_activity`. No FK to trips on purpose (cascade deletes).
- **Lookup cache** (migration 027, `lib/places/lookupCache`): `cachedLookup(kind, key, days, fetcher)` on `find_cache` (service role), counting hits/misses in `lookup_stats` via `bump_lookup`. Used by the connector's text search (30 d), place details in importGooglePlace (30 d, shared across users), and route lookups (already cached, now counted). /admin shows "Cached, 7 days".
- **Card versions** (migration 028): `cards.version` rises on every change (trigger `bump_card_version`). get_trip returns it; update_card / remove_card take `version` and refuse with "Conflict: …" when stale, and always write conditionally on the version they read. The app's own writes are still last-write-wins (they don't send a version); they do raise it, so an AI's stale write is caught.
- **Database connections**: nothing connects to Postgres directly; every call goes through Supabase's REST API (supabase-js), which pools for us. There is no connection string to point at Supavisor.

## Connector → app → home screen (29 Nov 2026 brief)
- **app_url**: list_trips, get_trip and create_trip return `app_url` (`/trips/<id>` on the address the connector was reached on; lib/mcp/tools `appUrl`). The connector's instructions tell the AI to hand it to the user when planning is done.
- **Signed-out trip links**: middleware sends them to `/?signin=1` with the page in the `auth_redirect_next` cookie (an hour), and the landing page opens sign-in (`openSignIn`). auth/callback returns there. /login used to drop the page. auth-actions keeps a waiting `/trips/…` or `/oauth/authorize` cookie over the front door's default `/trips`. The connector's own sign-in also lands on `/?signin=1`.
- **"Add Roam to home screen"** (`ui/InstallBanner`, rules in `lib/install/installPrompt`): trip screens only (`/trips/<id>`, its day, its plan; not the list, map, settings), 1.2 s after landing, never when standalone. Android: holds `beforeinstallprompt` from mount, "Yes" fires it; "Later" waits 30 days; accepted or `appinstalled` ends it. iPhone Safari: Safari's four taps as chips (••• → Share → Add to Home Screen → Add), "Later" on the title row. Funnel: install_shown / install_later / install_accepted. Copy is his: "Add Roam to home screen", "Later", "Yes".

## Share: always choose the trip (30 Nov 2026, mock approved after three rounds)
- After the place is picked, ShareCatchClient ALWAYS asks; it never pins silently ("what happens if you have
  three trips nearby?"). The list is only the journeys within NEARBY_KM (`nearbyJourneys`), closest first, each
  with its dates (`datesLabel`), "Closest" on the first when there are two or more, then "Start a new trip ·
  <town>" (`cityOf` from Google's address_components). A back arrow ("A different place") replaces the row.
  Far-away journeys and the Wishlist are gone from this screen, at his word: "why are there so many things".
- "Start a new trip" opens Plan a journey with the town filled in and `then=/share?…&choose=<place>`
  (newJourneySeed `then`, /share links only). After creating, the form goes to `then&into=<trip id>` and the
  share screen pins the place on it at once. A trip with no dates was considered and dropped: no trip has
  ever had null dates and the switcher, budget and week view assume them.

## Connector flight search (1 Dec 2026)
- His ruling: no booking or payment through Roam. Nobody buys a flight from an AI without seeing the alternatives, so Roam only finds flights that suit the trip. The traveller books on the airline's site, then the AI adds the flight with add_flight. Duffel booking was ruled out: Duffel has no hosted pay page for an offer we picked, a Roam pay page was rejected, and the fees would land on him. Affiliate search (Aviasales, Discover Cars) was rejected as low quality. Kayak sandbox access was granted 1 Dec 2026 (key emailed to Brennan@Direnfeld.com).
- **Kayak replaced Duffel the same day.** Duffel's live mode needs a card on file, and he will never pay. `search_flights` (lib/mcp/flightSearch) now calls KAYAK's Flights Search API (Affiliate Network, free). lib/flights/kayak builds the request and reads the answer, and lib/flights/shortlist cuts it to 3 to 5 options (best all-round, cheapest, fastest, cheapest nonstop), each with `why` and a `book.url` (KAYAK's link to the seller).
- What the trip fills in when the caller leaves it out:
  - home airport: users.home_airport
  - destination airport: arriving_at on the trip's flight cards, else the first *airport* (not the city code) that KAYAK autocomplete finds for the destination's name
  - dates: the trip's dates
  - passengers: party_size/party_ages. Codes are ADT for 18+, YTH 12–17, CHD 2–11, INL for a lap infant under 2.
- Each option carries add_flight settings. Only the first way carries the cost, so the budget doesn't count it twice.
- **How KAYAK searches:**
  - POST `/i/api/affiliate/search/flight/v1/poll?apiKey&userTrackId` with {searchStartParameters, resultParameters}.
  - Then POST the same URL with `&cluster=` and {searchId, resultParameters} every 1.5 s until status is "complete". In sandbox that takes about 30 s, against a 35 s cap and route maxDuration 60.
  - resultParameters: priceMode "total", pageSize 200, sort bestValue, and maxStops 0 for nonstop.
  - Results are ids into the shared legs, segments, airlines and providers tables.
- **What KAYAK insists on:**
  - `userTrackId` must be a fresh UUID per search.
  - `x-original-client-ip` is required. route.ts takes it from x-forwarded-for into Ctx.clientIp.
  - The `User-Agent` must look like a browser: "Roam/1.0" is rejected as INVALID_USER_AGENT. We send an honest `Mozilla/5.0 (compatible; RoamTripPlanner/1.0; +url)`. Never fake a real browser.
- **The switch.** It's off unless `ROAM_FLIGHT_SEARCH=on` AND `KAYAK_API_KEY` is set. A Tool whose `on()` is false is neither listed nor callable (tools.ts toolList/callTool).
  - `KAYAK_API_HOST` defaults to sandbox (https://sandbox-en-us.kayakaffiliates.com): mocked prices, US market only, 250 searches an hour, and the key expires 3 months after it was issued (issued 1 Dec 2026).
  - While on sandbox, the result's note starts "TEST DATA" so the AI doesn't present the prices as real.
  - Production needs KAYAK to grant it. Then set KAYAK_API_HOST to the production host, and KAYAK_CURRENCY (e.g. CAD) if wanted.
- lib/flights/kayakSample.json is four real results from a sandbox search, used as the test fixture.
- **Hotels and cars (same day):** `search_hotels` and `search_cars` live in lib/mcp/kayakSearch, and their pure parts in lib/kayak/hotels and lib/kayak/cars. They share flights' switch, key, host and client (`kayakClient`/`kayak` in flightSearch.ts). Each option carries book.url plus add_stay or add_car_rental settings.
  - **Hotels are GETs, not polls.** `/api/3.0/hotels?destination=…&checkin&checkout&rooms` is repeated until `isComplete`.
    - destination is `klatlon:lat,lng` from the trip's map point, or the hotels autocomplete `entityKey` for `near` or a trip with no point.
    - The list gives only a nightly `lowestRate` and no booking link. So `/api/3.0/hotel?hotel=khotel:…` is called once for each hotel shown, to get its whole-stay `totalRate`, room, seller and `bookUri`.
    - The live API puts those rates under `results`, not `rates` as the docs say.
    - `searchTimeout` returns HTTP 400, so never send it.
    - rooms looks like `2:9,7|1`. KAYAK finds no hotels for five in one room, so the default is four people to a room.
  - **Cars poll like flights:** `/i/api/affiliate/search/car/v1/poll`.
    - Pick-up is an airport IATA code, or a city id from the cars autocomplete. The default is where the trip's flight cards land.
    - Times are whole or half hours only. Drop-off is at the same place.
    - Cars with fewer seats than the party are dropped, unless none fit.
    - Prices use priceMode "total", and `days` comes from KAYAK.
  - Test fixtures: lib/kayak/{hotelsSample,hotelSample,carsSample}.json, all real sandbox answers. Sandbox hotels are made up: Rome hotels have Cambridge, MA addresses.
- **Tours through Viator (2 Dec 2026):** `search_tours` lives in lib/mcp/tourSearch, and its pure parts in lib/viator/tours. It's offered only when `VIATOR_API_KEY` is set (Brennan's production key #8440, Basic Access, partners.viator.com → Tools → API Access, account P00335507, 8% commission). It's separate from the KAYAK switch.
  - Two POSTs to `https://api.viator.com/partner/search/freetext`. Headers: `exp-api-key`, and `Accept: application/json;version=2.0` (without the version, Viator returns 400). The first POST uses searchType DESTINATIONS to get the place's destination id. The second uses PRODUCTS, filtered to that destination and the trip's dates, with up to 50 results in `VIATOR_CURRENCY` (default CAD).
  - The docs page is drawn by script, so WebFetch sees nothing. The whole OpenAPI spec is in the HTML's `__redoc_state` (curl the page). Viator's example answer has no `productUrl`, even though the schema lists it.
  - Prices are Viator's from-price per adult. `productUrl` is the affiliate link and must be passed on unchanged. Viator's terms say its content may not be put anywhere search engines index, so it stays in connector answers and off public pages (front page demo included).
  - pickTours keeps tours with 4.3 or better on 10+ reviews when at least 3 qualify. It shows Viator's top match, best rated (a rating pulled towards 4 when reviews are few), most booked, cheapest, and a private tour.
- **Tours row in Bookings (2 Dec 2026):** `toursRow` in lib/booking/viator renders under Flights/Stays/Car in ToBookSection. It is NOT a checklist RowKey. Tours are optional, so the row has no Booked/Not needed menu and stays out of Book on Kayak, the trip list's booking marks, the night-before toast and the budget.
  - The link is Viator's search for the destination's first part, with `pid=P00335507&mcid=42383&medium=link`. That is exactly what Viator's link tool adds (partners.viator.com → Tools → Links), and it earns 8% on anything booked from the visit.
  - When open, the row shows no circle, because an empty ○ would read as a job left. It shows a green ✓ when a Booked card on the days is a tour: sub_type tour, guided or hosted, or notes naming Viator, which search_tours' add_places settings write.

## Booking deadlines: removed (2 Dec 2026)

Brennan removed booking deadlines from Roam entirely, after rejecting every in-app list and every calendar setup as "too complex for an end user". His ruling: reminders are the AI's job. Claude or Muse puts them straight in the user's own calendar; Roam doesn't do calendars. The connector's add/list/update_deadline tools, the card's Book by field, the "Remind you to book?" sheet, the Reminders tile and /api/calendar are gone. The tables trip_deadlines and calendar_feeds are still in the database, untouched, so this can be reversed. Don't rebuild any of it without asking.

## Boarding passes and booking files offline (2 Dec 2026)
- Files live in the PRIVATE `card-attachments` bucket and open through signed links, which need signal. `hooks/useSaveFilesOffline` (called beside useSaveDaysOffline in DayViewClient, phone only, upcoming journeys, once per 30 min) copies every boarding pass (`details.travellers[].boarding_pass`) and attachment into Cache Storage `roam-files-v1` under `/__roam/file/<path>`, plus the journey's attachment rows (the Bookings sheet's select) under `/__roam/file-index/<trip>`. Over 15 MB is skipped. Logic and tests: `lib/offline/fileCache`.
- Readers try the signed link, then the saved copy (saved copy first when `navigator.onLine` is false): `hooks/useFileUrl` (FlightPass passes), AttachmentsPanel rows and list, DocumentsSheet. A pass never saved says "Not saved on this phone yet" instead of "Opening…" forever.
- `public/sw.js` never fetches these; its activate cleanup keeps every `roam-files*` cache (a test reads sw.js for it). VERSION was NOT bumped for that change: a bump drops every saved day until the next 12-hour save.
- Connector: the server instructions now tell the AI how to record bookings made outside Roam (match the existing card from get_trip, then update_card booked/confirmation/paid_total/currency; a new card only when nothing matches; ask when two could).

## Front page hero photo rotates (3 Dec 2026)
The hero picture is a random one of Brennan's own trip photos each visit, never the same twice in a row (last pick in localStorage `roam-hero-last`). The list and the picker live in `src/lib/landing/heroPhotos.ts`; the files are `public/landing/trip-hero.jpg` plus `hero-*.jpg`, at 1600px wide and under 500 KB, which the test enforces. The photo is picked after mount, so server and client agree, and fades in once loaded; the CSS must never hard-code a `url()` on `.rl-hero-img` (also tested). To add a photo: only his Drive photos, no faces, resize, add a row.

## Send this day (4 Dec 2026)

The phone day header has a share glyph beside the back arrow ("Send this day", `data-testid="send-day"`).
It opens the phone's share sheet (`navigator.share`, else clipboard + toast) with the day as plain text
from `lib/day/dayMessage`: trip name · date · Day N · day title, timed stops, "Also:" for untimed,
"Staying at", and the shared-page link only if one already exists (sending never creates a link).
It orders and clocks cards through `agendaOrder` / `cardTimes` — the house-rules test fails any other
comparator on `start_time`. Brennan's ruling: a small, plain button, not a pill; no "send tomorrow",
prep lines or photo previews ("too clever"). Two 44px glyphs a side keep the centred date at 96px inset.

## get_today in the connector (4 Dec 2026)

`get_today` (lib/mcp/tools.ts, logic in lib/mcp/today.ts) gives an AI today's and tomorrow's plan on
the trip that is on (or `underway:false` with the next trip), weather (Open-Meteo, best effort) and
`heads_up` — flight, check-in/out, closed or opening late (getOpeningHoursConflict), rain >= 60%, last
day. Roam can't message anyone: the server instructions tell the AI to check it each morning and the
evening before and do the reminding (his ruling: reminders are the AI's job). Same ordering rule as the
app (agendaOrder / cardTimes). Rejected the same day: tap-to-copy rows, and a "never rank paid tours
above better free ones" rule ("how would you define better").

## Connector link: bare address and no instructions to the AI (5 Dec 2026)
- Muse showed "Add custom connector" asking for a Client ID when given just `roam-roan.vercel.app`: the front page answered its POST with HTML, so it found no OAuth. The middleware now rewrites an app call at `/` (POST/DELETE without `next-action` or a form body, OPTIONS, GET for text/event-stream) to /api/mcp (lib/mcp/rootAddress, edge-safe). Browsers and the page's server actions still get the front page.
- Muse refused the link pasted into chat: "didn't pass a safety check". The plain-text answer used to tell the AI "do it now, without waiting for the person to ask", which reads as a prompt injection. connectorGuideText now only describes, in the third person; setupGuide.test fails on any "you"/"your". Never write fetched-page text that orders an AI around.
- The link itself did not change: still /api/mcp everywhere, so the website needed no update.

- 5 Dec 2026, later: Vercel logs proved Muse's chat shows its "Secure credentials store" Client ID box WITHOUT contacting Roam (zero requests when Dad tapped Connect), so no server change removes it. Hand-made client `roam` (redirect locked to Muse's agent.meta.ai callback, inserted by SQL into mcp_clients) is the answer, and connectorGuideText names it so Muse relays it. The resource in /.well-known/oauth-protected-resource is now the site root (prefix of / and /api/mcp). `[connector]` console.log lines trace metadata/register/401.

## Cruises and tours through the connector (5 Dec 2026)
- His dad's Silversea cruise, planned by Muse: 74 of 86 cards were notes. The connector had no door to the app's cruise model or to tours, so the AI fell back to notes. Now `add_cruise` (lib/mcp/cruise `cruisePlan`): "Board <ship>" and "Disembark <ship>" on a terminal place of their own (logistics/transit, no Google id, `terminal()` in tools.ts), a Port card per port of call (docks → all aboard, `nights`), and "Day at sea" day titles. Boarding is never a Port: a Port on boarding day reads the evening as ashore in cruiseDays. A town already in the user's places becomes logistics/port when used as a port of call.
- `add_tour`: an activity/guided place with no Google id (Viator excursions are not on Google), map pin from `near`, website = book_url, card details.booking_url. search_tours options now carry `add_tour` settings (were add_places, which Google rarely matched).
- add_note (and add_tour) titles lose a leading clock and PLANNED/PROPOSAL; notes lose "PLANNED — not booked" (`tidyTitle`, `tidyNotes`). Server instructions: no note per meal or routine moment; times in fields, booked is a field.
- 5 Dec 2026, Brennan: "we can't have any notes being created by the ai unless we specifically tell it to". add_note requires `user_asked: true` and refuses otherwise; a walk or free time somewhere goes in with add_places for that place (market, waterfront, beach). Every tour gets a photo: the one given, else Unsplash on `tourPhotoQuery(title, near)` (needs UNSPLASH_ACCESS_KEY, which is in Vercel but not .env.local, so a local one-off script gets no photo).
- add_cruise reuses a port's card already on that day (Muse added the towns before calling it; his dad's cruise showed every port twice). Trap: the Edit tool and heredocs turn `` in a regex into a backspace character if it passes through a JS string; check with JSON.stringify when a regex test fails oddly.

## Cruise cards (5 Dec 2026, mock v2 approved)
- The boarding and getting-off cards (components/cards/CruiseCard, logic lib/cruise/voyage) are a transit place whose card title starts "Board"/"Embark" or contains "Disembark" (`cruiseRole`). They hide the travel-leg From/To rows and show their own body: boarding = ship photo, board time, ship sails (`details.sails_at`), all aboard "usually" 30 min before, suite/deck/booking, a route map with an arrow per leg, a strip of the days; getting off = the morning (bags the night before, docks, off by `details.off_by` or "Usually by 9:30 am", that day's cards, the flight with spare time).
- Times the cruise line did not give are labelled "usually", never stated (Brennan's rule: don't present a guess as fact).
- The ship photo is Wikimedia Commons (lib/cruise/shipPhoto), picked once by add_cruise and kept as `details.ship_photo {url, credit, page}`; the credit is shown because the licence needs it. Getting off uses a stored photo of the port near the terminal, else the ship.
- During the cruise, each day's Port card already says docks → all aboard; don't put day-of status on the boarding card (Brennan: nobody goes back to day 1 to see day 6).

### Cruise cards, round 2 (5 Dec 2026)
- **Hidden = `cards.archived = true`, never `archived_at` alone.** The app filters `.not("archived","is",true)`; a card with only `archived_at` set still shows. Code that asks "is this card gone?" reads `archived`.
- **The route is drawn on a real map**: `lib/cruise/voyage routeView` fits the stops in Web Mercator and returns the centre/zoom for a Mapbox static `light-v11` image (satellite was "not on brand", 5 Dec 2026) plus each stop's pixel. `placeLabels` keeps labels off the route line and off the Mapbox logo/credit boxes.
- **Board/disembark rows show the card's own title and a ship** (`lib/cardTitle isCruiseCard` → `cardTitle`, `iconSubType` → "cruise" → `directions_boat`). Not the terminal name under a train.
- **The cruise sheet has no time chip / Booked row**: the Board / Ship docks time is the chip; Booked is a BookedTag under the title.
- **Tours: the AI supplies the description and the photo.** `add_tour` takes `description` (2–4 sentences) and warns when it is bare or there is no photo; `update_card photo` sets a tour's (non-Google) cover. The server fallback is Unsplash, then Wikimedia Commons (`fetchCommonsPhoto`: town-named, scenery first, never vehicles/plaques), and it misses often (the Pitons are filed under Soufrière) — so the instructions push the AI to bring the operator's photo.
- **Commons photos carry a licence credit**: stored as `places.details.photo_credit` / `photo_page` and shown on the single-photo view (`PlacePhotoGallery credit`). Wikimedia throttles anonymous bursts: send the `UA` with a contact URL, search one at a time.
- **AI instructions**: a meal out is a recommended restaurant (add_places), never a "lunch" note; getting to the airport is add_travel.
- **A tall card body must not sit in the sheet's fixed top.** `CardBottomSheet`'s top is `flex-shrink-0`; only the region below it scrolls. Put a tall body there and on a real phone (~375×660 with Safari's bars, not the harness's 812) the scroll area shrinks to nothing. The cruise card and the flight pass scroll the whole sheet as one (`wholeScroll = passOn || !!cruiseAs`). Check any tall header at 660 px high.
- **Cruise cards, round 3 (5 Dec 2026)**: boarding is laid out like the flight pass (`cruise-pass`: start → end, nights, board/off times, then Ship sails / Booking / Suite); the route (map + day bar) folds to one line like the flight's Airport row; no ship photo; no notes, checklist, Recommended by or Add details on either cruise card. Your morning stays open on the getting-off card.
- **Week labels never sit on a plan** (5 Dec 2026, Dad's Pitons tour under "Docked in Castries"): the Docked line, On board / At sea and In the air take the first spot clear of the day's cards (`lib/week/labelSpot labelTop / bandSpots`), else they are left out. Any new label on the week grid goes through it.
- **AI flights carry passengers**: add_flight / update_card take `passengers` [{name, seat}] → `lib/flights/travellers withPassengerList`: one card, one boarding pass per person (swipe), boarding passes kept when the list is given again. Before this the AI put "Seats: Ira 19A, Arlene 19C" in notes and there was one pass.
- **The connector can share a trip**: `share_trip` (needs user_asked: true; up to 10 addresses) and `get_sharing`. The email, Resend call and the trip_invites record live in `lib/invites/send.ts`, used by both the connector and /api/share/send-invite, so the two doors send the same email.

- **Flights on a time grid (5 Dec 2026):** the desktop week places blocks with `gridTimes` (lib/cardTime): a same-day flight sits at TAKEOFF. The phone day grid does too since 5 Dec (card at takeoff, the band label below it, takeoff glyph via iconSubType). The phone list row (CardSurface) too: rail at takeoff, "YYZ → BGI · lands 2:25 PM". `cardTimes` still means "when you land" for the pass, car pickup and the list's free-time gaps. Don't change `cardTimes` globally; 8 tests depend on it.

## Guides (6 Dec 2026, clickable mock approved: https://claude.ai/artifact/6fGLhSA7HrMCcre5qZZoVN)
- What a cruise line or host gives you that is NOT a booking (shore-excursion booklet, house guide, host message). Table `trip_guides` (migration 031): owner writes, members read. `content` is ONE shape for every kind (lib/guides/guide): places (a cruise: one per port with its date; a rental: one) → groups (the source's own headings) → items. `kind` decides what + does: place → add_places (map), tour → add_tour on its port's day, service → asks which day, then add_note (or "Not sure yet", no day).
- Door: Bookings → one **Guides** row under Tours (DocumentsSheet `GuidesRow`, passed into ToBookSection as `extraRow`; guests see it atop their list when a guide exists). It opens GuidesSheet (z-75): Upload a guide (PDF/photo) or paste a host's message; a booklet opens on its ports, a port shows 4 per group + "N more"; a rental opens straight on its groups. After +, the tip shows a green ✓ and where it went.
- Reading: POST /api/guides (Haiku, max_tokens 16000, quota `readGuide` 30/day, daily spend cap). Only Vercel has ANTHROPIC_API_KEY, so a real read can only be tested live. Dad's 68-page booklet = 116 tours in 9 ports.
- The app's + goes through POST /api/guides/add, which calls the connector tool itself (`callTool`), so the app and the AI add a tip identically. It writes card_id/where back onto the item.
- Connector: get_trip returns `guides` as one short line per tip (guideSummary) and tells the AI to plan from them first; get_guide gives one guide/port in full with each tip's exact add call; add_guide reads pasted text. A PDF must be uploaded in the app.

## The once-a-day animation (6 Dec 2026)

On a phone, the first open of the day plays one short full-screen animation, then gets out of the way. Three files:

- `src/lib/dailyFx/pick.ts`: WHICH one. Holiday (25 Dec, 1 Jan, 14 Feb, Lunar New Year from a date list that ends in 2035) beats a traveller's birthday beats the weather; plain cloud plays nothing. Halloween and Canada Day were mocked and dropped by Brennan: a holiday has to be one "everyone celebrates".
- `src/components/fx/engine.js`: the drawing. One canvas, a 375-wide space scaled to the screen, every position a pure function of time, so any frame can be drawn alone. Plain JS on purpose (it came from the approved mock).
- `src/components/fx/DailyFx.tsx`: WHEN. Mounted once in `(app)/layout.tsx`. A holiday plays on any screen; a birthday and the weather need a journey, so `DayViewClient` calls `offerDailyFx({ tripId, weather })`, with today's forecast only when the day on screen is today; DailyFx reads it at the hour it plays. Once per KIND, per journey, per day (6 Dec 2026, Brennan: "what happens if the weather changes over the course of the day?"): morning sun does not stop the 3pm storm, but each kind plays once. localStorage `roam:dailyFx:played` holds `{date, done: ["tripId:kind" or "app"]}` (pick.ts playScope / readPlayed / markScope); a holiday plays once for the whole app and then nothing else that day. It starts 1 s after the screen opens (START_DELAY_MS) and skips if you moved to another journey in that second.
- The canvas is `pointer-events: none`. A touch fades it early and still lands on what is underneath. Never give it a click handler.
- Phone only, and nothing at all under `prefers-reduced-motion`.
- There is no heat animation. Four versions were mocked and none read as "hot" (6 Dec 2026), so a hot clear day plays Sunny. Do not add one back without a mock he likes.
- Opening the forecast does NOT replay the animation: it would cover the forecast he just opened.
- To look at one: `?dailyfx=<kind>` on any app address plays it now on any device without marking the day; `/dev/fx?kind=<kind>&t=<seconds>` freezes a frame in `next dev`, and `/dev/fx?kind=app` exercises the once-a-day rule. Headless Chrome will not go narrower than about 500px, so check frames in the browser pane at the mobile preset, not with `--window-size=375`.

## The phone's forecast (6 Dec 2026)

Tapping the weather line on the phone day screen opens one row, not a panel: `PhoneForecast` (eight two-hour columns, 8a to 10p, all on screen, no sideways scroll). The rules are `src/lib/weather/forecastRow.ts`:

- Time and temperature always. Sky icons only on a day whose sky changes; a rain chance only under hours at 20% or more. On today, the current two hours are tinted and labelled "Now".
- The coming days are not in the panel. While it is open, each date in `DayStrip` carries its own icon and high/low (`outlook` prop). Closed, the strip is exactly as before: nothing under the dates.
- Tried and rejected by Brennan, do not bring back: a temperature curve ("too sleek, hard to know when the temperatures are"), plans pinned on the row (the weather stands on its own so a day can be planned around it), and any version that drops the coming days.
- It stays open from day to day: once opened it is open on every day of that journey until he closes it or opens the calendar (`src/lib/weather/forecastOpen.ts`; a day change remounts the screen, so the fact cannot live in its state). A fresh load starts closed.
- Desktop keeps the old popover (`WeatherExpansion` + `HourlyStrip`), which the Plan board also uses.
- To look at it: `/dev/forecast?case=steady|changing|today` (add `&closed=1`) in `next dev`. The phone viewer blocks Open-Meteo, so `/dev/phone/day` never shows weather.

## Sunset in the weather line (7 Dec 2026, mock: https://claude.ai/artifact/Ve7EwnjL2cmtbi2g5GfzrS)
- The line under the month (`components/day/WeatherSubtitle`, moved out of DayViewClient) ends with a sunset mark and the time ("7:57", no PM; `lib/weather/conditionText` `sunsetLabel`). Open-Meteo's `daily=sunset` rides on the existing forecast call (`DayWeather.sunset`, "19:57"); it returns 00:00 where the sun does not set or rise (Tromsø in December), and then the line shows no sunset.
- The phone's line has 183 px between the header buttons (it may run 8 px past each side). To make room the phone line has no ▾ arrow, no dot before the sunset and 3 px side padding; the computer's keeps its arrow and dot. The note's wording is part of the fit: "cool after 3" (no AM/PM) and "rain midday" (was "showers midday"). Every phrase is measured at `/dev/forecast?case=line`; the widest is 190 px. A new phrase must be added there and measured, and stay within 14 letters (tested).
- Brennan chose the line over the forecast row ("the weather line made more sense"); the two-hourly row is unchanged.
- Rejected the same day, do not re-propose: on today, fading finished stops, opening the list at the next stop, a "Now" label on a stop, or an Outlook-style current-time line in the Day view ("just going to stress people out in case you want to switch plans"). The forecast's "Now" column stays: that is weather, not the plan.

## Booking links for the connector (8 Dec 2026, get_booking_links)
- The To book rows' Kayak links have ONE source: `checklistRows` (lib/booking/checklist) builds each row's `search` = `{ url, site, criteria }`, with `url = searchUrl(criteria, site)` (lib/booking/kayak). A row's `url` is exactly `search.url` when open, null otherwise. The connector's `get_booking_links` (lib/mcp/tools → lib/booking/links) returns those same searches plus Viator's tours link; overrides edit the criteria and call `searchUrl` again. Never build a Kayak URL anywhere else; `links.test.ts` asserts screen URL == connector URL for every fixture journey.
- Both read the same columns (lib/booking/load `TRIP_COLUMNS` … `HOME_COLUMNS`; ToBookSection selects them too). The connector takes arrival airports from `find_cache` only — never a Claude call for a link.
- `search_flights` / `search_hotels` / `search_cars` are the KAYAK sandbox (made-up prices, sandbox-clickout links); `get_booking_links` is the real public search, no prices. `linkMode` reads production/sandbox off the host.
- Same day: the Flights link departs on the journey's own outbound flight day when one is on the days (the night-before guess only without flights), and the Car link picks up on the day and time the flight LANDS (its `flightsInAir` span), so Tuscany's 7 PM red-eye gives PSA 25 Aug 14h, not 24 Aug 21h.

## The week sideways on a phone (8 Dec 2026, mocks D–F approved)
- Turn the phone on its side on the Day view and `components/week/WeekGlance` covers the screen:
  days across, 8 am–10 pm down (stretched for earlier/later cards in the shown week), no scroll.
  Trigger is `(orientation: landscape) and (max-height: 520px)`, only when `phone && !example`.
  It fetches the journey's `in_itinerary` cards the first time it opens (the Day view loads
  only today's); today's edited `localCards` win. Portal to body at z-[95].
- Before a flight it says when to leave home and when to be at the airport, as the day card does (21 Dec 2026). `WeekGlance` needs `home`; the words are placed first and move clear of stops and of each other. A missing home drive is worked out once per flight and saved, never for a guest.
- View only. A tap opens the card: same day → `handleCardTap`; other day →
  `/trips/{id}/days/{dayId}?card={id}`. Opening hides the week until the phone is turned upright.
- Rules are `lib/week/glance` (tested on real Tuscany + Dad's cruise, `lib/week/fixtures/glance.json`):
  ports name the day and are not blocks, ship time pale blue with "Sails 6pm", flights a grey band,
  legs a dotted line labelled only when 45 min+ ("→ Florence · 1h") or ending at the stay
  ("→ Villa Zambaldi"), subtitle = port / "At sea" / typed theme / autoDayTitle.
- Geometry (`stackStops`): every stop gets one readable line; a long name gets a second line ONLY if
  the next stop leaves room. Always giving two lines pushed Florence's Vivoli an hour late. A stop
  inside a longer one (same start counts: Cinque Terre's lunch at the start of Vernazza) is inset
  on the right half, and the long block's words keep to the left half.
- Preview: a throwaway `/dev/glance` page rendering `<WeekGlance forceOpen cards=… />` at 844×390,
  or the built-in browser pane resized to 844×390 on `/dev/phone/map-tus28`. Do not commit either.

### Sideways week, round 2 (9 Dec 2026, his phone screenshots)
- One strip of every day of the journey, scrolled freely both ways (no ‹ › pages); 3.5 days on
  screen (the half day says "more this way"; four left side-by-side stops at 90 px); hours never
  squeeze below 40 px each, the week scrolls up and down instead. Opens on the day you were on.
- Looks like the phone day view (DayGrid) with Outlook's touches: filled blocks, 4 px corners
  (both screens; "the corners seem a bit too rounded"), a bar on every block (booked firm, not
  booked faint), "10 AM" rail, weekday small + date large, the trip's today in a dark circle, and a
  red now-line on today's column.
- A tap shows a details panel on the right (name, when, address, Directions) over the week; the
  full card sheet looked wrong sideways. Turning upright with a card picked opens it in full.

### Sideways week, round 3 (9 Dec 2026, approved from mocks)
- Mock first, every round: a dev preview page on the glance fixture at his phone's sideways size
  (770×355), screenshots to him, push only on his yes. Never commit the preview page.
- The look is B of three directions drawn after Google Calendar, Apple Calendar and Outlook: pale
  fill, a bar and text in the kind's colour, no icons, 2 px corners, hours as plain numbers, 4.5 days
  across. Travel is a hairline that says where to ("→ Florence · 1h 20m", C's labels). Header is just
  "Wed 1"; day names were removed at his request.
- A stop inside a longer one nests below its name (Apple's way), not side by side: half a column
  made "Vernazza" unreadable. lib/week/glance stackStops; a test breaks if the nesting goes.
- Names drop bracketed asides (brief()). A time shows only when all of it fits.
- All-day row: one bar per stay across its nights, the port / "At sea" per cruise day, untimed cards.
- The cruise says what the computer week says: "On board", "At sea", "Docked in X · 8am".
- Booked gets a ✓; no stripes for "not booked" (1 of Tuscany's 83 cards is booked).

### Sideways week, round 4: the card beside it (9 Dec 2026)
- A tap opens the real card sheet docked on the right: `<CardBottomSheet side …/>`, 300px / 40vw,
  no backdrop, the week still scrolls and the tapped card scrolls clear of it. Brennan rejected a
  purpose-built panel after three rounds ("Why aren't you just using the same format that's an
  existing card and just putting it on the right side of the screen?"). Do not build a second card
  for this view; change the sheet's `side` mode instead.
- `side` mode only: photo 72px (screen is a third as tall), the phone's short address even past md,
  no grab bar (it can't be pulled away). Tested in CardBottomSheet.side.test.tsx.
- Edits in the docked card go back to the Day view via onDayCardUpdate / onDayCardDelete when the
  card is on today; other days' cards update the week's own copy.
- The week's card query includes `photo_t0:photo_cache->t0` so the cover is the cached photo (no
  Google cost). Turning upright with a card open still opens it full-size.
- Condensed (9 Dec 2026, his phone: "can't really scroll to the bottom… too tall"): in `side` the
  whole card scrolls as one (wholeScroll), the ✕ is sticky in a white circle, the kind pill is its
  icon alone (the word ran under the round buttons at 300px), and a booked card says Booked once.

- **Sideways map (9 Dec 2026).** A phone turned sideways is ~690px wide, still under md, so `.mobile-container` kept it in the 390px column. `globals.css` unfolds the column to 100% only for `[data-screen="map"]` under `(orientation: landscape) and (max-height: 500px)`; `mapLandscape.test.ts` guards both halves.

## Settings rebuilt (9 Dec 2026)
Settings (TripSettingsClient, both the phone overlay and the page) was rebuilt from a phone prototype he reviewed. Its rules:
- The name IS the heading (26px input, `aria-label="Journey name"`), the place under it; no grey caps labels anywhere. Rows are named by `SettingsGlyph` icons. BookingsSection and EntrySection take a `glyph` prop for this look. PartyPicker, NewJourneyForm and CopyJourneySheet have it too (23 Dec 2026): `BOXED_ROWS` with `SettingsGlyph` rows; no caps labels.
- Groups are thin outlined boxes on white (`GROUP` in TripSettingsClient). He rejected hairlines alone ("floating") and grey fills ("weird bubbles").
- No cover photo, no Cruise switch (cruise is set on the new-journey form only), Bookings is one line of counts (`bookingCounts`).
- People block: You, each guest once, then a dotted + "Invite by email" row (a bare email box didn't read as sharing), then Copy link + Revoke. From 3 guests up it folds into one row of faces, "16 people · 5 waiting" (`lib/share/people`, FOLD_AT).
- Preview and the trip Picture were REMOVED (TripPicture, lib/share/tripPicture deleted): the sideways map is the whole-trip view now. Don't bring them back.
- One swipe moves one sheet (9 Dec 2026): a sheet opened inside an Overlay (Bookings, Copy, Dates, Delete) is in the overlay's DOM, so its touches bubble to the overlay's drag. `useSheetDrag` lets the innermost sheet claim the touch and ignores touches inside a `NESTED_SHEET_ATTR` element. Any new sheet opened from an overlay: spread `NESTED_SHEET_ATTR` on its root. To check on the phone, the harness screen must wrap the screen in `<Overlay>` (the bare `settings` screen can't show this bug).
- No how-to copy (9 Dec 2026, Brennan cut 18 lines in one pass): no "Tap to…", "Swipe for…", "Drag its pin…", no reassurance like "Nothing changes until you approve" or "nothing is lost", no lines explaining how the app works inside. Keep: irreversible-action warnings ("This can't be undone"), errors, privacy warnings ("Guests can see this."), and a line that says what a button will do before you press it.

## Connector fixes from the Japan 2028 replan (9 Dec 2026)
- The connector's instructions live in `src/lib/mcp/instructions.ts` (SERVER_INSTRUCTIONS, tested), not inline in api/mcp/route. Deadlines stay removed: the text and add_note say the reminder goes in the user's own calendar.
- `trips.party_ages` is often only the children's ages (Japan 2028: [10, 8, 5] for five). `kayakParty` fills the rest of `party_size` with adults, as `lib/party partyFrom` does; `partyOf` prefers birthdates when there is one for everyone, as ages on the first day (`ageOn`).
- An activity cost sent to the connector without a currency is stamped with the destination's (`costDetails(a, local)`); a booking's (stay, flight, car, travel) is left as given. get_trip shows `cost: null` on an unpriced activity; get_budget lists `excursions` per card.
- update_card `check_out_date` changes a stay's nights in place (a stay = one card on its check-in day with details.check_out).
- KAYAK sandbox results go through `markSample` (lib/mcp/flightSearch): sandbox: true, SAMPLE_LINE first in the note, and the add_* settings lose their price so a sample never lands on a card. The sandbox answers HTTP 400 for 2028 dates and outside the US.

## World map (/world, 9 Dec 2026)
- `/world` = components/world/WorldMap.tsx: a Mapbox globe of pins from lib/world/pins (`worldPins`): a journey's destination is "been" when past (isPastJourney) and "booked" otherwise; archived, the sample trip, journeys with no coordinates and journeys within 100 km of home are left off; every wishlist_destinations row is a "wish" pin. His rulings: an icon per kind (plane / tick / heart), no country shading, no merging nearby pins, legend rows hide and show a kind.
- Doors: the globe between Plan a journey and the avatar, in AppHeader (`showWorld`, Journeys only, not the landing demo) and DesktopMasthead (off a journey).
- A wishlist row links its Google place (`wishlist_destinations.place_id`, migration 032). The world map's search and Your year's search both import the place through /api/places/bulk-import before inserting the row. Sandwich Harbour is left unlinked: Google's best match was a booking office 42 km away. An unlinked row still opens a bare card.
- A tapped wishlist pin opens MapPinPopup in `wishlist` mode: Google's kind (lib/world/googleFacts, from places.details.types), the description (editorial_summary) and the review count, "Plan a journey" (seeded with the place), and Remove takes it off the wishlist with Undo. No note editing and no type sheet in that mode. Trip maps don't show the description, by design.
- places.details now carries editorial_summary and user_ratings_total (lib/places/fetchDetails FIELDS). Both are Atmosphere fields, which `rating` already bills, so they cost nothing extra. Places saved before 9 Dec lack them.
- TRAP: a symbol layer on a globe never finishes its fade-in, because the map keeps re-rendering, so pins stay washed out. The world map passes `fadeDuration: 0`. The fog's `range` must stay at or below 20; [20, 30] is rejected and the map falls back to dark space and stars.
- Legend (9 Dec, his ruling: "a legend that can expand like on the map view"): Booked / Been / Wishlist follow the trip map Filter's rule (lib/map/tapFilter: a tap narrows to that kind, tapping again shows everything). Narrowed to Wishlist, its kinds open beneath it: Cities, Regions, Countries, Nature, Sights, Hotels, Food, Other (`wishKind` in lib/world/googleFacts, from Google's types). Each kind narrows the same way.
- Descriptions: Google writes no editorial summary for a city, region or country, so `wishlist_destinations.about` (migration 033) holds Wikipedia's first sentence (lib/world/about: title search, then the page summary, kept only when the page's coordinates are within 1,000 km of the place). Both searches fill it when a place is saved. The card shows Google's text first, otherwise this one followed by a grey "Wikipedia" credit (CC BY-SA). Wikipedia answers HTTP 429 to a client that sends no User-Agent.
- `been_places` (migration 034, own-rows RLS): places he has been with no journey, as "Been" pins. 37 were loaded 9 Dec from his Drive photo folders (01. Pictures geography folders + 09. Family Trips) and Gmail "Travel research" labels. Left off: places within 100 km of home, places within 50 km of a journey's pin (SAME_PLACE_KM), and labels that may have been research only (Austin, Cuba, Maine, Mexico, Sicily, Washington, Quebec, Trip with Alex & Iulia). Tapping one shows only its name.
- Phone header: the globe is a navy disc like the + beside it (his ruling 9 Dec; the outlined version stood out).
- 9 Dec, second round: the legend IS the trip map's Filter, shared (components/map/FilterPills: FilterToggle, CategoryPill, SubPill; FullMapClient uses the same pieces). His ruling: "don't try to recreate things that we've already built". Booked / Been / Wishlist pills; with one kind chosen its sub-pills open above it (Been: Journeys / Places; Wishlist: its kinds). `subCounts` / `shownPins` in lib/world/pins.
- Colours: Booked navy, Been green #1D9E75, Wishlist periwinkle (grey Been was too close). Hollow pin = no journey behind it (a been_places row), the trip map's hollow/filled rule. Wishlist pins stay filled.
- been_places has place_id + about (migration 035). Every past place opens MapPinPopup in wishlist mode with removeLabel "Remove from map" (Undo re-inserts the row). The page loads `places(*, photo_t0:photo_cache->t0)` like the trip pages, so the card's photo comes straight from storage, not /api/places/photo. Cover photos for all 52 world-map places were stored 9 Dec (one per place, through the photo store). Sandwich Harbour is linked to the attraction ChIJueq5lG7OdhwR2BtGQexGaA0, not the booking office.

## World map one-time animations (9 Dec 2026)
- 17 scenes, each the first time something happens on /world. Drawing: `components/world/worldFxEngine.js`
  (pure function of `t`, like `fx/engine.js`); when: `lib/world/milestones.ts`; placing on the globe:
  `components/world/WorldFx.tsx`. Played state: localStorage `roam:worldFx:<userId>`; the first open plays
  the opening and counts everything already true as played. `?worldfx=<kind>` forces one.
- The engine draws in 375 units across the SHORT side, so a sideways phone keeps sizes. Scenes take real
  screen points from `map.project` (pin tip = the point); the globe radius is `globeRadius(zoom)`.
- Never name a file `worldFx.*` beside `WorldFx.tsx`: Windows is case-blind and tsc fails (TS1149).
- Sideways phone: `fitZoom` (lib/world/globe) sizes the globe to the short side, and the world screen must
  not take `md:top-16` when `phone` (812 wide crosses `md`, which leaves a blank masthead band).
- The phone viewer takes `--land`, `--q=worldfx=<kind>` and `--at=<ms,...>` (timed shots) for checking these.

### The globe is drawn before the tap (22 Dec 2026)
- "Opening the wish list view with the globe takes too long": nothing began until the tap. Now Journeys (JourneysHost) makes the globe off screen 0.6 s after it settles, pins on it (`lib/world/warmGlobe`), and fetches `/world` in full (`hooks/useFreshPage`, shared with the day's journey map). WorldMap takes that globe in a layout effect and gives it back on closing, so reopening is instant too.
- `lib/world/globeMap.makeGlobe` is the only maker of the globe, its style and its pin layer. WorldMap adds only its taps, and takes them off (`release`) before giving the globe back.
- The pins must be drawn ahead too: the first symbols take the map about two seconds, long after the globe shows.
- A page fetched ahead can be a minute old. `lib/world/keptPlaces` (places as last shown) and the phone's own journey list win over it, by `servedAt`. Any new data on /world needs the same care.

### Sideways, the globe is a wall map (22 Dec 2026)
- A phone held sideways (`isSideways` in lib/world/globe: wider than 1.2 × its height, so a keyboard never triggers it) gets a flat map of the whole world (`wallMap`). It is equirectangular on purpose: mercator filling the width cut off the top and bottom, and he saw it at once. `makeGlobe` switches the projection itself on Mapbox's resize; WorldMap's `sideways` only moves the controls (search is a round button, zoom goes top right). Computers always keep the globe.
- TRAP: changing projection redraws the land a moment after the pins, so the map is hidden until "idle", then fades in. Behind it the screen is the map's own sea colour (`SEA`), which also hides the map's edges when it is dragged.
- TRAP: a sideways phone is over 768px wide, so `md:` styles and MapPinPopup's computer card apply. Pass `small` to keep the phone's card. The computer's top bar (z-40) shows too: the phone's map sits at z-45 to cover it, and a test page without that bar hid the bug. His own phone is 715 × 338 sideways (dpr 2.5), under 768, so test that size as well.
- With the whole world in view the wall map cannot be moved, and zoomed in it stops at its edges (`wallBounds`, `hold` in globeMap). His ruling, 22 Dec. A move of our own goes through `globe.fly`, which lifts the edges until it lands: they lag a frame, and on a slow phone they stopped the map short so the card opened off the screen. Test with CDP CPU throttling.
- The one-time scenes are drawn for a globe, so they wait while it is flat (WorldFx `flat`).
- Pins (`pinSize`): three quarters size with the whole world in view, full size from zoom 3.2. Been with a journey to open is green, been without one is the same pin paler (`BEEN_SOFT`). This replaces hollow/filled, which he couldn't read. He rejected dots, push pins, and red and yellow the same day.

### World map: Wishlist / Been (9 Dec 2026)
- Search results carry two buttons, **Wishlist** and **Been** (`addPlace(p, kind)`); the Filter no longer decides where a search saves.
- A world-map place card shows `KindSwitch` (Wishlist | Been) beside Plan a journey; moving calls `wishToBeen` / `beenToWish` in WorldMap (insert the other table's row, delete this one, toast with Undo). No dropdown: he rejected the in-card list as too big.
- **One pin card everywhere (22 Dec 2026, his rule):** "Don't make cards in here for pins that are going to be different from everywhere else in the app." On a phone the world map's card is the trip map's: one line, the Wishlist | Been switch on the left, discs on the right, the ink one first (Plan a journey where a trip has Directions). Remove shows in the opened card, at the end of the line with the kind and the stars. There is no Less button on any pin card (his call, 22 Dec): pressing the photo makes it bigger and smaller. The Plan pill in the lines below is the computer's only.
- **Moving between Wishlist and Been must be one tap back, in the same spot.** Links that named only the other side failed at once ("it's hard to go back"), and the "moved to Been" toast landed on the switch on a sideways phone. So no toast when the card stays (`stays` in WorldMap); year, why and location are carried there and back. On a screen under 480px tall toasts sit at the very bottom.
- The opened card on a sideways phone puts the photo beside the words (`beside`, BESIDE_W/H in MapPinPopup). Test the opened card too, not only the closed one.
- World-map cards have no Directions door. On a computer, website/call sit on the "Remove from map" line.
- Every card, place or journey, opens on its pin on phone and computer (`anchorCard`); Filter and zoom stay. Switching Wishlist/Been keeps the card open: the effect skips a re-select at the same spot, and the card is keyed on its spot, not its row id. `fitZoom` returns 1.9 for a box with no height yet (it was log2(0) and shrank the globe to a dot).
- Zoom +/− buttons bottom-right on phone and computer (hidden behind the phone journey card).
- `?worldfx=off` turns the one-time animations off, for screenshots.
- Trip and week maps' Mapbox zoom (`.mapboxgl-ctrl-group` in globals.css) wears the world map's joined white pill.
- A journey's card on the world map is the Journeys photo card made small: `TripCard compact menu={false}`, 210px wide, on its pin. He rejected a white place-style card (10 Dec 2026).

## Hidden `role="dialog"` elements are always on the page (10 Dec 2026)
Featurebase injects two `role="dialog"` iframes and the phone's install banner (`md:hidden`, role=dialog) is mounted on a computer too. Any "is a dialog open?" check must count only on-screen, non-iframe dialogs (`getClientRects().length > 0`); a bare `document.querySelector('[role="dialog"]')` is always truthy live (it silently disabled the week's arrow keys in jsdom-green code). Also: the build's tsc target rejects spreading a NodeList (`[...querySelectorAll()]`); use `Array.from`. `npx tsc` locally does not catch it on every file, the build does.

## MCP connector: the seven fixes (13 Dec 2026)
- History: `get_trip` returns `been_before` and `repeats` from his earlier trips within 60 km (lib/mcp/history). `add_places` refuses a place he has already been to unless `revisit: true`. Archived, cut and interested cards don't count.
- Events are their own cards (`add_event`; details.event in lib/mcp/event, with tickets not_announced/on_sale/booked and a projected schedule that must name its basis). They render in EventDetail.
- `add_flight` is indicative unless it is booked or has a confirmation (details.indicative). The dashed "Indicative" tag is IndicativeTag in CardBadges. Marking it booked clears the flag.
- Budget nights follow the stays' check-in/check-out (lib/budget/stayNights) unless he typed nights on the Estimate screen (`nightsTyped`).
- `get_trip.pace` lists empty half-days (morning 9–12, afternoon 13–17) and light days (lib/mcp/pace).
- Booking links fill missing airports through lib/booking/airportLookup (cache, then Haiku once). The party comes from birthdates, then party_ages, then the head count; `update_trip.travellers` saves names and birthdates.
- No deadline tool, on purpose: the AI handles reminders.
- **Which day a flight card sits on (13 Dec 2026).** `details.departure_date` (ISO) marks a card on the day it LEAVES; `lib/cardTime.onDepartureDay` checks it, and `storedOnLandingDay` is false for those cards. Without it, a landing earlier than the takeoff still means "kept on the landing day" (Rome AC890, entered by hand). The connector's add_flight/update_card always write departure_date, arrival_date, departure_tz and arrival_tz. They also refuse an arrive_date or overnight that the airports' clocks contradict (`lib/trips/nights.flightDateCheck`). The demo red-eye and the two Japan 2028 flights home were backfilled.
- `lib/trips/nights.nightCheck`: every night is a stay, the ship, or a night in transit; get_trip returns `warnings` and each day's `night`, and create_trip/add_stay/add_flight return warnings. The phone Day view prints "Night in transit · lands LHR Sun 14 Mar, 6:30 AM" (`data-testid="night-in-transit"`).

## Create my trip (19 Dec 2026, commit 5262247)
- Plan my trip has no button on either map. Its only door is the Start here row "Create my trip" on the empty days: on the week it dispatches `roam:create-trip` (WeekMap opens PlanMyTripSheet with `create`); on the phone it pushes `/trips/<id>/map?create=1`.
- Create mode finds places with Google only (no Claude): `/api/find` mode google for self_directed + restaurant around `findBases()[0]`, then `lib/plan/createTrip.pickPlaces` (rating ≥4.2, ≥50 reviews, ≤30 km). **Google's cached results for a country-wide centre span the whole country** (Italy's "things to do" returned Venice, Pisa, Amalfi, Milan); without MAX_KM the draft sends a Rome family to Venice.
- Which days a draft can fill is `lib/plan/startHere.createDays`, which runs the planner's own `draftDays` + `paceDays`. The planner leaves the first and last days of trips longer than 2 days as travel half-days, and enforces breaks (maxRun). `breaksFor` resets on taken days, so it cannot see planned days; createDays counts the run itself. If the card's day logic disagrees with the planner, the card sits on a day the planner will never fill and stays there forever.
- Week: the card sits inside the first fillable day's column and hides while the "Planned N places" tray is up. It is 312px over an empty week, and stacks (`narrow`) inside one column once the week has stops, so it never covers them.

## Plan it for me (19 Dec 2026)
- The new-journey form has two equal buttons, "Plan it for me" and "I'll plan it myself" (Brennan's labels; don't rename them without asking). A share-in (`seed.then`) keeps one "Plan this journey". Where each one opens is `lib/tripHref` `newJourneyHref`. Plan it for me goes to `/map?create=1` on a phone and `/plan?create=1` on a computer. WeekMap reads `?create=1` on mount and removes it from the address, so a reload doesn't plan again.
- The empty-days card (StartHere) says "Plan it for me" too, and fills only the empty days.
- A plan ends with ONE toast on every screen: "Journey planned" + Undo with `stayOn: /trips/<id>`. That's a toast with no timer: it goes on Undo, when another toast replaces it, or when the address leaves the journey. The week's own tray (count, Where to stay, ×) is gone. Where to stay stays in the ⋯ menu.
- Keep the Cruise row on the new-journey form. Since 9 Dec it's the only place to mark a cruise.

## Fixes that stay fixed (20 Dec 2026)
Brennan: "fix the situation so it doesn't persist, not just do these point solutions." Each of these lives in one shared place with a guard test:
- **Delete confirmations**: only `components/ui/ConfirmDelete` (small card). `ConfirmDelete.test.tsx` fails if any other component writes "can't be undone".
- **Covers**: `lib/coverPick` skips Unsplash photos of people, vehicles and rooms (Palm Springs got a DeLorean shoot). Every cover goes through it.
- **Open apps stay current**: `components/ui/StayCurrent` + `/api/version` (`NEXT_PUBLIC_BUILD` from `VERCEL_GIT_COMMIT_SHA` in next.config). An open app reloads onto a newer deploy when it comes back to the front or changes screen. Before this his phone ran pre-fix code for an hour after a push.
- **Plan it for me, any destination**: `lib/plan/createTrip` `widerLabels` (a neighbourhood name finds nothing → broader names) and `draftCentre` (a country → centre where its sights cluster). Long stays search museums, parks, then tours past the 20-result cap (`MORE_TODO_KINDS`). `lib/plan/pace`: the going-home day is near home and half a day (5+ day trips).
- **Pin drop**: `lib/fx/pinDrop` + `components/fx/PinDropFx` (app layout). Any element with `data-card-id` gets its pin flown in from the map (maps call `setMapProjector`) or dropped from above. Plan it for me drops pins, then plays the ending.
- **"Journey planned · Undo"** closes on a tap anywhere else after `STAY_GRACE_MS` (6 s, so skipping the ending keeps Undo).
- New-journey Travellers default: the person's most recently made, unarchived journey.

## The trip lives on the phone (20 Dec 2026)
The day screen draws every day from a copy of the whole trip on the phone; the server draws only the first day opened and corrects the rest in the background.
- `components/day/DayHost` wraps DayViewClient on the day route: holds the copy, swaps days with `history.pushState` (no server render), refreshes after writes, on return to the app and on a tap when older than 15 s. DayViewClient without its `copy` prop (the demo) works as before.
- `lib/offline/tripCopy` decides whose version of a stop wins: this phone's until the server has had time to hear about it (`wrote` from queuedWrite, or HOLD_MS), then the server's. Every card write must go through `queuedWrite`, or it holds only HOLD_MS. `lib/offline/tripStore` keeps copies in IndexedDB, wiped at sign-out.
- After a day swap Next still thinks the first day is open. So never call `router.refresh()` from the day screen: it rebuilds the screen and shuts an open card. Use `refreshDay`.
- **Step 2: every screen reads the same copy.** `lib/offline/tripSync` holds one copy per trip (`seedDay`, `seedMap`, `seedWeek`), saves it, and while a screen is up asks every 15 s whether anyone changed the trip (`tripMark`: card versions, a few KB) and fetches the trip only if so. DayHost, MapHost and PlanHost draw from it through `useTripSync`; their screens' `copy` props report edits into it. The list of journeys is `lib/offline/journeys`; Settings' travellers and sharing are `lib/offline/settingsCopy`.
- **An answer held back is asked for again.** When the server's row differs from one just edited here, `TripCopy.held` is set and the sync keeps no mark, so the next look (15 s) fetches again. Without it, two people changing the same stop within 10 s left one phone on the old time for good. The admin view keeps the page's own read-only answer: it has no trip_members row.
- **`components/offline/LocalScreens` is the app's router.** It overrides Next's router context, so every Link and `router.push` first tries `localHref` (`lib/offline/localRoute`): when the trip, the screen's code and the stop asked for are on the phone, only the address changes and the screen is drawn here. Otherwise Next opens it as before. `router.refresh()` on a screen drawn here refreshes the copy instead. A new screen that should open at once goes in `screenOf` and `Drawn`.
- No signal at an address with no saved page: `public/sw.js` answers with the saved Journeys page as a frame and LocalScreens draws the trip from the copy.
- Do not warm anything with a server action: one still on its way when the screen changes makes Next redraw the page. Use a GET route (`/api/trips/[tripId]/share-state`, `/api/journeys`).
- The card selects in `loadTrip` and the day, map and plan pages must match, or a stop changes shape when the copy arrives (`loadTrip.test`).
- Nothing is kept for the admin view, and signing out calls `forgetEverything`.
- Checking it in headless Chrome: set the phone user agent with `--user-agent`, not CDP. The service worker's requests ignore the CDP override, so the server sends the computer's links.
- A preview's sign-in returns to the branch's own address (`lib/siteUrl`), which must be in Supabase's Redirect URLs.

## One day map for the whole journey; every map opens on its pins (21 Dec 2026)

- Brennan: the map "hiccups" between days, and "goes to like a map, then jerks to the map with the pins".
- `lib/map/keptMap`: the day screen still remounts per day, but its map is parked on unmount and taken by the next day in the same frame. A still of the old map and pins covers it until the new tiles are drawn (900 ms at most), then fades. No glide or zoom on a day change (his 6 Oct ruling). `preserveDrawingBuffer` is on so the still can be copied.
- `DayMap` redraws pins only when `drawnFrom` changes: a new pin input (a field a pin or the frame reads) must be added there or it will not show.
- Day, trip and week maps call `fitBounds` right after the map is made, not on `load` (which waits for every tile). Never pass `bounds` to the constructor. Pins are drawn at once; `[data-pins-wait]` hides them only until the icon font is in.
- `mapReady` / `ready` on the trip and week maps still mean loaded, because travel lines need the style.
- Between screens too (his ask, same day): `coverWithDayMap` fills the screen with a soft blur of the day's map until the journey map has drawn (never the sharp day map in its old place: he saw "this rectangle" and it looked broken); `leaveBigMap` + `coverDayBox` make the day's box a soft, pin-free window on the journey map on the way back; `openDayMap` fades the first map in over a grey box. `NEW_MAP_MAX_MS` / `OPEN_MAX_MS` (2.5 s) cap each wait. Never cut the cap to make it feel faster: at 0.75 s the cover lifted on bare grey. Fades only, no glide.

## Day ⇄ journey map, both ways drawn (21 Dec 2026)
- Back to the day: the journey map calls `keepParked(PARK_UNDER_MAP_MS)` (lib/map/keptMap) so the day's parked map waits, whole, while it is open, and `keepParked(PARK_MS)` as it closes. The day takes its own map back, sharp, instead of a blurred stand-in while a new one draws.
- To the journey map: `lib/map/warmJourney`, started by `DayHost` on a phone 0.4 s after a day settles, makes the journey map off the screen, on the journey's frame (`lib/map/journeyFrame`). `FullMapClient` takes that very map (`takeWarm`) instead of making one, so the tap opens on a drawn map with no cover; its options must match FullMapClient's. Not taken within 5 s of leaving the day, it is removed. The map page itself is fetched in full while the day is open (`DayHost`), so the tap does not wait on the server either.

- **A Bookings row opens the booking itself (22 Dec 2026).** `rowTap`: a file, else a list when there are several, else the card. Cards open through `lib/booking/openCard`: the screen underneath (Day, week) takes the event when it holds the card, otherwise the caller goes to `/days/<id>?card=<id>` (the desktop redirect keeps `card`). Sending someone to the day alone looked like a dead tap when they were already on it.

- **Budget (22 Dec 2026): one box, no ticks.** Numbers are typed over in place (`Num` in EstimateClient). A typed 0 means not needed: the car and dog flip their own switches, the rest go in `assumptions.notNeeded`, and "Budget from this journey" skips them (`withPrice`, `blankPrices` in lib/budget/model). Unpriced shows a dash. Dog boarding renders only for `dogOwner` (a budget of theirs has it on). Excursions are edited in their own fold; the line follows the cards at the rate in use.

- **Your year on a phone (23 Dec 2026)** is `phoneYear` in YearView: two boxes (open windows, weather), under md only. The computer keeps its card and timeline. A window he added carries its own x in the list; one a journey now covers is listed last, only to be removed. Help is the same look: outlined Ask a question, then one box.

- **When to go (23 Dec 2026; was Your year)** is on everyone's Journeys once a journey has dates. `familyDates` null = not the household: long weekends come from `lib/yearView/holidays` (worked out by rule from users.home_country, plus the province's or state's own from users.home_city; Canada and the US so far). **Home city** (lib/homeCity, migration 039) is one value on the person's row, picked in Profile or, while empty, from a row in When to go; both open `HomeCitySheet`, and picking fills in home_country. Its region counts only while home_country agrees. Here:, no birthdays, no school lane. `computeOpenWindows` takes the `calendar` to use. The section reads nothing until opened. The weather picker lists the wishlist but never adds to it or removes from it: the world map is where the wishlist is kept.
- **Two live addresses (23 Dec 2026):** planwithroam.com is Roam's address; roam-roan.vercel.app still serves the same app (old links, home screens, AI connectors) and must not be redirected or removed without a plan for those. `lib/siteUrl` holds both. Sign-in returns to the address it started on, so both `/auth/callback` URLs must stay in Supabase → Auth → Redirect URLs. Links the app writes itself use `LIVE_SITE`.
- **Google sign-in is on our own address (23 Dec 2026):** lib/googleSignIn sends people to Google directly and Google posts an ID token to /auth/google, which Supabase checks (signInWithIdToken); then /auth/callback?signed_in=1 does the last steps. No supabase.co on Google's screen. Google verified the name and logo the same day, so the app is "In production"; public/google76adfb545b912c79.html proves ownership and must stay. The supabase.co redirect was removed from the Google client for that, so signing in with Google on a preview address no longer works (use the email link). A new live address must be added to LIVE_HOSTS AND to Google Cloud (project Roam, Web client 1, redirect URIs, as https://<host>/auth/google). Localhost and previews still go through Supabase.
- **One day on the big map (23 Dec 2026):** the Day chip beside Filter, every screen and guests. The map always opens on all days. Rules in lib/map/dayPins (roles stop/home/other/saved/hidden, frame, pickableDays), pin dressing in lib/map/dayLook, calendar in components/map/MapDayPicker on the shared tiles components/day/TripDays (also PhoneDayCalendar). A day change never moves the camera on screen: holdPicture, jump, revealMap (Brennan: "makes me dizzy"). A filter never greys a day or drops the picked one. Calendar and Filter are never both open; a pin card or a map tap closes them. Numbers are the day page's own order; the bed uses stayRuns. Tapping a category pill resets its kinds.
- **The map's one search (23 Dec 2026):** components/map/search/MapSearch, one component on both maps; the bar and Find places folded together. Nothing opens until you type: ideas on an empty box were vetoed twice in one evening, as a page and as a line of buttons; do not re-propose. Typed: their own places, then the search, then names (autocomplete with names=1, never a text search per keystroke). lib/search/ask reads facts, day, hour and own places out of the words; /api/search asks Google (New) Text Search once with every fact (Enterprise + Atmosphere, about 4 cents, shared a week in find_cache); lib/search/judge checks hours and facts on the phone and writes the green line, with what does not fit in grey. Photos load only for rows on screen, through the fetch-once store, with refs read from the shared answer, never from the caller. + saves to the map, never to a day (his ruling); only what was just added comes off with a tap. A question about the trip's hotel opens Where to stay. Shapes: sheet (phone or iPad upright, and the week's map under 700 px), side, left (iPad sideways, computer); always INSIDE the map (hung over the week it could not be closed). His rulings: the map is never covered while typing (a short dropdown, once you type); a tap on a result only shows its pin, Details is a second tap; a swipe down goes back one step (details, list, map) and the ✕ over results closes them; the details card is about half the screen with ‹ › on photos; every event links somewhere (lib/search/link); $ to $$ in the grey line. New words to understand go in lib/search/ask with a test; scripts that play different travellers caught ten faults a unit test never would. cameraForBounds' centre leaves the padding out: use its zoom, b.getCenter() and an offset.
- **Bookings' circle, Add, Past journeys (23 Dec 2026):** the circle is one tap each: booked, not needed, back to ○. No pop-up menu, no ✕, no Edit screen, no "Booked?" after Kayak: each was mocked and turned down as "adding more stuff". A long press still holds the cost and the file. Add to this day and the phone's Past journeys and Archived sit in ui/boxedRows' box; the kinds carry no examples under them. When he calls something clunky, take a control away before adding one.
- **Messages from the admin (24 Dec 2026):** Brennan approves each one (`/api/admin/message`, or Approve all on a stuck list, 200 at a time); rows go in `admin_messages`, `lib/admin/note.ts` holds the rules, `/api/note` hands the person their newest one and `NoteHost` shows it on Journeys only. Not through Help: Featurebase's free plan can't start a conversation, and people on it never see `help_messages`. A message is checked again when it is shown: nothing while they are away, after they carried on, or when it is old, and the countdown is counted from that day. Step `Note` is his own words and does reach someone on a trip. Never send a test to a real person: use his own account.
- **Email from the admin (24 Dec 2026):** `/api/admin/email` sends one approved message through Resend (`FROM_DEFAULT` in lib/invites/send, admin@planwithroam.com, for every email Roam sends; the old `SHARE_FROM_EMAIL` setting on Vercel is no longer read) with replies to admin@planwithroam.com. It is the only way to reach someone who never signed in; for anyone else "Email" under the message switches to it. The address comes from their account, never the request. Same table, `channel = 'email'`; `/api/note` shows only `app`.
- **Where people live, in the admin (24 Dec 2026):** `lib/admin/lives.ts` (address, city, province, country, passport; Profile no longer says only they see the address), read page by page in `/admin` because the API stops at 1,000 rows. `Person.now` is the trip they are on today, their own or as a guest, and being on it means no nudges. It comes only from what people put in Profile: a "Where do you live?" row on Plan a journey was built and turned down the same day ("is going to freak people out"). Don't ask for it.
- **Sign-in links are Roam's own (24 Dec 2026):** `lib/signin/link` makes the link with the service key and sends it through Resend; Supabase's sender (2 an hour for everyone) is only the fallback. The link opens `/auth/email`, a page with one button, because mail scanners open links and would use them up. Limits per hour are in `LIMITS`; Resend takes 10 a second for the whole app, so a 429 waits its turn. Resend's rules ban cold outreach: that goes from Outlook, never from here, or sign-in could be cut off with it.
- **Three ways to send (24 Dec 2026):** In Roam, Email or AI above the message in `components/admin/People`. AI shows only for people who connected one; `lib/admin/pending` hands the note once, added to the next answer their AI gets from Roam's connector.
- **Trips filters (24 Dec 2026):** `lib/admin/tripFilter`, one dropdown a line. A line beside a card's close button needs `clear:both`, or the floating ✕ pushes it in.
- **A trip's own address (24 Dec 2026):** the middleware sends a browser opening `/trips/<id>` straight to its screen (`lib/trips/door`). Don't `redirect()` from a page under a `loading.tsx` for something a browser opens directly: the loading screen has already gone out, and React logs error 419. A trip that isn't shared with them goes to `NOT_SHARED`, and Trips says so.
- **Admin through the connector (24 Dec 2026):** `lib/mcp/adminTools` gives Brennan's account alone the `admin_` tools (`adminTools(userId)` is the only door, never list or call them another way); they and `/admin` share `lib/admin/load`, `shown`, `send`, `decide` and `tripPlan`, so change a number, list or sending rule there, never in one place only; `admin_send` and `admin_block` act only with the code from their own preview (`lib/mcp/confirm`), and anything Roam doesn't record goes in `NOT_RECORDED`, never guessed.
- **Message results and signup sources (24 Dec 2026, migration 042, applied):** every admin send saves `wording` (A/B from `nextStep`, `Own` if edited) through `saveWithWording` in `lib/admin/send`; `admin_tracking()` is read in `lib/admin/load`; a new outreach channel is added in `src/lib/signin/source.ts`; links look like `/?from=ig-dm-a`, never anything personal.
- **Travel warnings (24 Dec 2026, migration 044, applied):** `/api/cron/alerts` (daily, needs `CRON_SECRET`) reads Canada's v2 feed and the State Department's (`lib/alerts`), keeps each country in `advisory_state`, and puts rises in `trip_alerts` for trips under way or within 90 days. The admin shows them as "Travel warning"; nothing is sent until Brennan approves it as a Note, claimed first in `lib/admin/send` so it can't go twice. A feed that is short or whose words and numbers disagree changes nothing. US codes aren't ISO (AU = Austria): use `codeOf`/`US_CODES`. Not the older `data.international.gc.ca` feed: it was 15 days stale. Festivals: Brennan said don't build (24 Dec 2026).
- **`/dev/admin?more=1`:** the made-up admin with sources, message results and two travel warnings, for pictures.

- **Emails share one look (24 Dec 2026):** `src/lib/mail/shell.ts` (dark Roam bar, white box, one button). Admin emails (`lib/admin/email.ts`) turn the first planwithroam.com link into the button, add the trip card and "Brennan, Roam"; subjects are the standard list in `subjectFor` (no countdowns: "don't make them sound alarming"). Sign-in uses the same shell.

## Admin: Autopilot, send once, stop emails (25 Dec 2026)

- **Autopilot** is one switch on the Dashboard's "Stuck at" box (`admin_settings` key `autopilot`, migration 045). On, `/api/cron/autopilot` (daily, 14:00 UTC) sends what `autoList` (`src/lib/admin/autopilot.ts`) finds: people with a message ready who are "Stuck" under the three kinds in `src/lib/admin/kinds.ts` (not a customer, leave alone, stuck), by the way `bestWay` picks (their AI, inside Roam, or email; 50 emails a run). A step whose message brings almost nobody back (`duds`) is not sent. Off, nothing goes without his yes. 
- **Each step is sent once** (`askedBefore` in `src/lib/admin/model.ts`): per person for Sign in and First trip, per trip for Plan and Next trip. It used to come round every 14 days.
- **Stop emails**: every admin email carries a signed link to `/stop` (`src/lib/admin/stop.ts`); the button there sets `admin_people.no_email_at`, and `sendEmail` refuses them. Not built: bounces and email replies on the board.
- **Brake** (`src/lib/admin/brake.ts`): the daily run switches Autopilot off, and the Dashboard says why, when over 1 in 20 of the week's emails bounced or were stopped. **Bounces** (`src/lib/admin/bounces.ts`, migration 046): no webhook; the run asks Resend about each email by the id kept in `admin_messages.mail_id`, and a bounce or spam complaint sets `admin_people.bounced_at` and `no_email_at`. Connector tool `admin_autopilot` reads and flips the switch.
- Dashboard tile views: swipe left or right, the arrow keys, or the dots turn to the next tile (`swiped`, `nextMetric` in `src/lib/admin/shown.ts`).
- Autopilot never writes to the owner's own or family accounts: `Person.own` (`isOwn`, `familyNames` in `src/lib/admin/model.ts`) is anyone carrying an admin's family name (5+ letters) in their name or email; `kindOf` calls them "Not a customer". `firstName` gives "there" for a business, household or login. The day's 50 emails go to whoever was in Roam most lately, across steps. Timed 25 Dec 2026 on made-up people: the rules take 0.2 s at 10,000 and 1.7 s at 100,000, but the one-call snapshot is 8 MB and 81 MB; that read, not the rules, is what gives first.
- Under the Autopilot switch, when on: "Next run 26 Dec, 9-10 am: N people" (`nextRun`, `runText`, `nextBatch` in `src/lib/admin/kinds.ts`; Vercel starts the 14:00 UTC job any time in that hour) and "Last run: N sent" (`autopilot_last` row in `admin_settings`, written by `runAutopilot`). `Over` takes `swipe`, so a swipe works anywhere in the box. Percent bars are labelled with the number alone.
- The "Next run" row under the Autopilot switch opens one read-only list of every message of that run: who, how, the words (`nextList` in `src/lib/admin/kinds.ts`, tested to equal what `runAutopilot` sends). Brennan, 25 Dec 2026: one place to see it, nothing to approve, no extra tabs.
- That list is one row a step (how many, how they go, the words once; names behind the row), so it reads the same at 12 people or 10,000. A list opened from a Dashboard row has a Back button, and the phone Back returns to the Dashboard (`back` state + `history.pushState` in `AdminApp.tsx`).
- In that list the words carry a blank wherever they change per person (`blank`, `nextGroups` in `src/lib/admin/kinds.ts`): "[first name]", "[trip]", "[time]", "[N]", "[dates]", "[link]". Nobody's name is on a message; rows are grouped by those words (Brennan, 25 Dec 2026).
- **Journeys on a computer wears the phone's boxes (27 Dec 2026, mock approved):** Past journeys and Archived rows sit in `ui/boxedRows`' white box, one per year, with the year above it ALWAYS (the computer's rows say "Mar 4–12"; the phone's say "Mar 2026", so the phone keeps no year line for a single year). When to go is a white box with the phone's heading. Turned down the same day: the phone's two When to go boxes side by side on a computer ("horrible"), and dropping the Holidays row. The month strip stays.
- **Journeys is white on a computer (27 Dec 2026, mock approved):** `JourneysView`'s root carries `md:bg-white`, matching the phone, Plan, Settings and Budget. The bare `/profile` page is still grey and was left alone on purpose: the Profile people open is the window, already white, and its rows and Sign out are shared with the phone.
- **Profile's five rows sit in `BOXED_ROWS` (27 Dec 2026, mock approved), phone and computer:** the same white box Settings' rows use. Sign out stays the pill button (his 26 Nov ruling); no icons were added to the rows.
- **The top bar's journey switcher has no small capitals (27 Dec 2026, mock approved):** "Upcoming" / "Past" at 13px semibold and dates as "Aug 24 – Sep 5, 2027", year included (`lib/trips/shortRange`), in the list and beside the journey's name. Same style as Past journeys' year label and dates.
- **Bookings and Guides open as centred windows on a computer (27 Dec 2026, mock approved):** `components/ui/centredSheet.ts` holds the three `md:` class strings (wrapper, panel, handle); the phone keeps its bottom sheet. While Guides is open, Bookings' panel is `md:invisible` so it never shows behind. Copy a journey is centred too, narrower (`SHEET_PANEL_DESK_NARROW`, it opens over Settings). Link place is still a bottom sheet on a computer (not looked at yet).
- **Privacy page wording (27 Dec 2026, Brennan):** Roam is spoken of in the third person, never "Roam's maker"; no "while Roam is being tested"; one "access is limited to what is needed to run and support Roam" line, as other travel sites do; questions go to admin@planwithroam.com.
- **One pin per place (27 Dec 2026, `lib/map/onePin`):** putting a saved place on a day still makes a second card and keeps the saved one (hand, map, Plan my trip; its "take them off" needs that). The maps (`WeekMap`, `FullMapClient`) draw the day card's pin only, carrying the saved card's thumbs-up; no card data changes. One journey had 21 doubled pins after Plan my trip.
- **Plan my trip keeps Recommended by (27 Dec 2026):** `buildDraft` copies the saved card's `recommended_by` onto each row it makes (`details: { plan, recommended_by }`); putting a place on a day by hand already copied the whole `details`.
- **Create my trip puts a restaurant on every planned day (28 Dec 2026).** After the first plan, `lib/plan/createTrip` `mealDays` lists each planned day with no restaurant and where its first place is; the sheet (`fetchMeals`) asks `/api/find` for restaurants there, keeps the best one within `MEAL_KM`, saves it, and plans again so the planner times the day around lunch. Before this, restaurants came only for days the saved places left free, so a journey whose own places filled every day got none.
- **The service client never reads a saved copy (28 Dec 2026).** In Next 14 a GET-only route handler keeps every `fetch` answer for good, even with `dynamic = "force-dynamic"` (only routes with a POST get revalidate 0). The daily Autopilot cron therefore read "nobody has had a message" every morning and sent the same 12 people the same message three days running. `lib/supabase/admin` now passes `cache: "no-store"` on every request (`freshFetch`, tested), and each cron route also exports `fetchCache = "force-no-store"`. Any new GET-only route that reads the database must do the same.
- **A day pin shows its own "Recommended by" (28 Dec 2026).** `lib/map/onePin` only hides the saved twin now; it no longer lends its thumbs-up to the day pin. Clearing the name on the pin used to leave the thumbs-up. A change to the name is written to the place's other cards on the journey (`lib/recommendedBy` `syncRecommendedBy`, called from the pin popup and the card sheet).
- **Admin: "Email not confirmed" (28 Dec 2026).** `admin_snapshot` people carry `confirmed` (migration 047); `lib/admin/model` `neverIn` says "Email not confirmed" for an account whose sign-up email link was never clicked, "Never got in" otherwise.
- **Admin tile windows pin the title and graph (28 Dec 2026).** In `Dashboard.tsx` the names sit in `.sc`, which scrolls; `.card.sw` is a flex column that does not (admin.css, last rule; under 521px tall it all scrolls as before). The phone people list shows `livesLine` under each name.
- **Admin tables: column widths drag (28 Dec 2026).** `components/admin/cols.tsx` `useCols(table)` gives each heading a style and a line on its right edge; dragging trades width with the next heading shown (`lib/admin/colWidths` `trade`), kept as a share of the table in localStorage per table and per column set (1400px and up, or under). Double-click a line to put the pair back. A new admin table should use it.
- **Admin names and look (28 Dec 2026, Brennan).** Last active (was Last on), Status (Where they are), Travellers (the People column and filter on Trips), Active users (Used Roam), New sign-ups (New people, also the Dashboard picker), Source (Came from), Never signed in (Never got in). People shows Email: a column after Person on a computer, its own line under the name on a phone. Table headings stick under the search bar on a computer (`frozenHead.test.ts` ties the two heights). Boxes 12px corners, controls 36px tall on a computer and 40 on a phone. Adding a People column means moving every `.pt th:nth-child` width and the under-1400 hide rule.
- Admin People list (28 Dec 2026, Brennan: "every attribute answers one question"): **Stage** (`stageOf` in lib/admin/model.ts: Sign in, First trip, Plan, Travel, Next trip; always exactly one, and it goes round) and **Needs attention** (`needsAttention` in lib/admin/kinds.ts: Yes/No, the same people Autopilot would write to). Never put a trip name, a count or a second question in either. Column order: People = Person, Email, Stage, Needs attention, Last active, City, Province, Country; Trips = Trip, When, Country, Travellers, Days planned, Last planned.
- Admin People buttons (28 Dec 2026, Brennan): the buttons above the list ARE the stages (`STAGES`, everyone counted once), so a button's number always equals the rows that say that word. On a stage's own list the phone row drops the repeated stage word and "Needs attention" sits on the email line, never a line of its own. A Dashboard "Stuck at" row opens its own list ("Stuck at Plan", `some.step`) that keeps that step's order, Approve all and results. Every admin button has the 10px corner of the search box (buttonCorners.test.ts); only faces, the switch and bars stay round.
- **Admin Messages (29 Dec 2026, mock approved: https://claude.ai/artifact/TQd6b3afxgq26AVekYzwac).** The fifth admin tab, laid out as Outlook: a button bar, folders (Inbox, Drafts, Sent with In Roam / Email / AI / Trip invites under it, Bounced), a list that is columns from 540px wide and stacked rows under it (the line beside it drags; width kept in localStorage `roam.msgs.listW`), and the open message with the rest of that person's conversation. Under 900px it is Outlook's phone layout, and Reply opens a box at the bottom. Rules in `src/lib/admin/messages.ts`, screen in `src/components/admin/Messages.tsx`; every class starts `g-` so nothing collides with the admin's own `.row`, `.tabs`, `.in`. Drafts are worked out, not stored: the people who need attention with their next message (Send = the People card's send; Delete = "skip"). Inbox = Roam's own Help chat (`help_messages`); unread means not answered, and Reply posts `/api/help/reply`. `lib/admin/load.ts` reads `admin_messages` (subject, sent_at, mail_status), both sides of `help_messages` and `trip_invites` directly, so no migration. Words are "Read" / "Not read" (Outlook's), never "Seen". Not built yet: Featurebase conversations and replies to admin@planwithroam.com in the Inbox, attachments, a Sign-in links folder (no record is kept of those emails), Mark as read.
- **Email to admin@ in the admin Inbox (29 Dec 2026).** `lib/admin/mailbox` reads the newest 100 in admin@planwithroam.com's Inbox from Microsoft Graph (app "Roam admin mail" in Brennan's Direnfeld.com Microsoft account, Mail.Read only, limited in Exchange to that one mailbox by an application access policy on the group "Roam admin mail scope"; settings `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, secret expires 28 Dec 2028). `loadAdmin` puts them in `snapshot.mail`; settings missing = none, Microsoft refusing = "missing". In `lib/admin/messages` an email is kind "in" with channel "email": matched to a person by address, answered by his next email to them, and no longer unread once opened in Outlook. Reply goes out as Roam's own email (`/api/admin/email`), only to someone with an account who takes email; anyone else is answered from Outlook. Roam cannot send from or change the mailbox.
- **Admin, 29 Dec 2026 (later):** the trip window has a "Shared with" section (`lib/admin/shared` `sharedWith`: guests who joined, by name and opening that person; addresses Roam emailed that haven't joined; "Nobody yet" otherwise). On a phone the admin's top bar has no "Roam" word so the five tabs share the width (his yes), and New message puts the To name on its own line.
- **Owner's connector, 29 Dec 2026:** `admin_messages` returns `emails_to_admin` and `admin_today` returns `emails_waiting` (email sent to admin@planwithroam.com, from `allMessages`; null and `could_not_load` when Microsoft can't be read, `MAILBOX_MISSING` in lib/admin/load); `admin_trip` returns `shared_with`. Still one connector at /api/mcp for everyone; Brennan has asked for two (admin, users) so Claude routines can run the admin one — not built.
- **Two connectors (29 Dec 2026, Brennan's ask, so Claude routines can run the admin one):** `/api/mcp` is everyone's and has the trip tools only, for the owner too; `/api/mcp/admin` (a one-line route re-exporting the same handlers; `connectorOf` in lib/mcp/tools tells them apart by address) has the `admin_` tools only and is empty for anyone else. Same sign-in for both. This supersedes "still one connector" above. A message approved for someone's AI is never handed out at the admin address.
- **Admin on a phone, 29 Dec 2026:** the search row and the row of lists stay pinned under the dark bar (`frozenHead.test.ts` ties the three heights); a swipe left or right moves along the row of lists and then on to the next tab (`lib/admin/swipeNav`; a window, an open message, a typing box and any row that scrolls sideways keep their own swipe; the ends stop).
- **Replying to email in the admin Inbox (29 Dec 2026):** a reply to an email in admin@planwithroam.com goes out from that mailbox through Microsoft (`replyInMailbox`, `/api/admin/mail-reply`), so it reaches anyone who wrote, account or not, in their thread. It needs the Microsoft app's Mail.Send permission; until that is granted the reply says "Reply from Outlook". Only ever a reply: Microsoft addresses it, Roam never names an address. An email counts as answered when the mailbox's Sent Items hold a later message in its conversation.
- **Needs help, 29 Dec 2026:** a trip leaving within six weeks is stuck only when fewer than half its days are planned and nobody has worked on it for a week (`planStuck`, `BUSY_DAYS`); a few empty days are normal.
- **Recent activity in a person's window (29 Dec 2026, clickable mock approved: https://claude.ai/artifact/D2JNc7YZ7BYYJ3WjYnyg74):** a box a day, a short line for each thing they did; "N more today" and "Show earlier" open the rest. Nothing new is recorded: `/api/admin/activity?user=` reads the last 60 days of `trip_activity` (their own card changes), `app_opens`, trips made, uploads, invitations and purchases when the window opens (never with the snapshot), and `lib/admin/activity` rolls changes within ten minutes on one trip into one line. Turned down on the way: a summary strip, lines that open to list every stop, arrows for direction ("too intense", "too subjective"). Not shown, because Roam doesn't record it: screens only looked at, renamed or deleted trips, how many visits in a day. `/dev/admin` shows made-up activity for everyone (`demoActivity`). On a phone the Dashboard's and Money's two dropdowns stay pinned under the dark bar.
- **Admin connector, where people stall (29 Dec 2026):** three read-only tools, fifteen in all: `admin_activity` (one person's days, the same lines as their window; `lib/admin/activityLoad` is the one reader for both), `admin_stuck` (everyone at a step side by side with what they changed, plus `in_common` counts) and `admin_trends` (each sign-up week and how far it got); the counting is `lib/admin/patterns`. Counts only: a tool never says why. A new admin tool means updating NAMES in adminTools.test and the count in api/mcp/route.test.
- **Visits (29 Dec 2026, migration 048, applied; Brennan's yes):** `app_visits` is one row per visit: started, last seen, and how many times each KIND of screen was opened (`lib/visits/screen` `screenName`: day, map, plan, budget, settings, journeys, world, profile, share; never a trip or a tap). `components/admin/VisitMark` (in the (app) layout) calls `mark_visit(screen)` when the screen changes and once a minute while Roam is in front; half an hour away starts a new visit; rows older than 12 months go as new ones start. Only the service role reads it. The privacy page says so; keep them in step. There is no history before that day.
- **Recent activity, second round (29 Dec 2026):** a planning line opens to its stops by name (`loadDetail`, read on the tap); every line says how long; the day shows "32 min in Roam" where visits are kept, else "18 min planning"; a visit with no changes is its own line ("In Roam for 12 minutes · Looked at Day, Map"). "N errors in 30 days" opens the list (`loadErrors`; ids and share links are taken out of the address by `screenPath`). All three read through `/api/admin/activity` and `lib/admin/activityLoad`. `.adm section` draws a box: use a div with role="region" inside a window.
- **Admin connector, seventeen tools (29 Dec 2026):** added `admin_errors` (one person's, or everyone's grouped by `errorKey`, most people first) and `admin_usage` (visits, minutes, screens opened); `admin_activity` and `admin_stuck` carry time in Roam.
- **Ignored people (30 Dec 2026, migration 049):** `admin_people.ignored_at` + `ignore_reason`, for test accounts, family and the owner's other accounts. `lib/admin/load` reads it onto the person (`ignored`, `ignoreReason`); in `lib/admin/model` their `why` is "Ignored", so they are stuck nowhere, have no message, are on the Ignored list and no other (`inList`), and count in no sign-up or usage number (money they paid still counts). `waysTo` is empty, `kindOf` is "Not a customer", and `lib/admin/send` refuses them even with his own words, so Autopilot and Approve all can't reach them. Set with `decide(…, "ignore" | "unignore", reason)`: the person's window (Ignore / Stop ignoring) and the connector's `admin_ignore` (preview, then the code; eighteen tools). The note is never touched. A search on Everyone still finds them, marked. Tests: `lib/admin/ignore.test.ts`, `components/admin/Ignore.test.tsx`, adminTools.test.
- **Answering through the connector (30 Dec 2026):** `admin_reply` (preview, then the code) answers one waiting item: an email by `email_id` (sent from the mailbox with `replyInMailbox`, then kept in the person's history by `keepMailReply` as an `admin_messages` row, step Note, channel email) or a Help message by `help_id` (`replyInHelp` in `lib/admin/reply`, which the page's `/api/help/reply` route also uses). Ignored people can be answered; blocked people can't. `admin_today` and `admin_messages` carry the ids and a `_total` beside every capped list.
- **The mailbox reads past 100 (30 Dec 2026):** when the newest 100 fill a page, `readMailbox` also reads every older UNREAD email (`UNREAD_PAGES`) and more of Sent Items, following only Microsoft's own next links. No `$orderby` beside the unread filter: Microsoft refuses it.
- **Junk by pattern (30 Dec 2026, migration 050):** `lib/admin/junk`: `readMatch` (a domain or never_confirmed, with dates; never a free-mail domain), `pick` (200 a call; never the paying, anyone who planned on 2+ days, the owner's own, or for a block the ignored) and `junkGroups` (look-alike sign-ups in `admin_today` and the Suspicious list). `admin_block` and `admin_ignore` take `match` instead of `people`; the reason or the pattern is kept on each person (`ignore_reason`, `block_reason`). Nineteen admin tools.
- **Outreach to people without Roam (30 Dec 2026, migration 051; Brennan's ask, and it supersedes "only ever a reply" above):** `admin_outreach` in the admin connector writes a NEW email from admin@planwithroam.com through Microsoft (`sendFromMailbox`, one email per address, never Resend: its rules ban cold outreach). Rules in `lib/admin/outreach`: 50 a call, his own subject and message per person, preview then the code; an address is written to once, ever (`admin_outreach` table, one row per address, claimed before the send); never someone with an account; every email ends with `OPT_OUT_LINE`; a "no thanks" reply or a bounce in the mailbox (`saidNo`) is kept on the row and they are never written to again. With no people it reads the history (who, when, wave, signed up since by matching email, opted out). Nothing else may call `sendFromMailbox`. Twenty admin tools.
- **Connect your AI inside the app (30 Dec 2026, clickable mock approved: https://claude.ai/artifact/TxmD6uhhcPkDNZkXtoJssz).** Rules in `src/lib/connect/ai.ts`, screens in `src/components/connect/`. "Connected" is read from `mcp_tokens` (a token of theirs that still works) by `GET /api/connect/status`, service role, the asker's own rows only; nothing new is stored and there is no migration. `aiStore` is the one store (kept in localStorage `roam:ai`, removed at sign-out); `ConnectAiHost` in the (app) layout asks once per page load, again on coming back to Roam, and every 3 s while the box is open and waiting. Doors: the sparkle `AiSpark` in the Journeys header and the computer's bar off a journey (grey = not connected, green and twinkling for 6 s after it connects, then navy; a lost connection is plain grey, never a warning, his ruling), the photo card on an empty Journeys (`FirstScreen ai="nudge"`: Connect your AI, then a "Plan your first journey" bar, then "See an example trip" as a line), the bar above the journeys (`AiBar`), and Profile's "Your AI" row. The card and the bar show for the first three openings of Roam only (`NUDGE_TIMES`, counted once per browser session) and never to someone whose AI has ever connected. His rulings on the way: never set Connect your AI against Plan a journey as two buttons; no tick on the profile photo; no "AI connected" line under the journeys; the connected box is one row ("Tell Claude to use Roam. Anything you'd do in Roam, just ask Claude to do it for you."). `FirstScreen` without `ai` (the front page demo) is unchanged. Not built: the landing page change (never approved), "Connected to Claude and Muse" for several AIs (it names the newest), a funnel tile in the admin (taps are Clarity events `ai_connect_opened`, `ai_link_copied`, `ai_connected`; who has an AI is already on the admin's People).
- **Where the AI door lives (31 Dec 2026; this wins over the paragraph above wherever they differ).** Rules: `src/lib/connect/ai.ts`; screens: `src/components/connect/`. Not connected, NOTHING is drawn at the top on a phone or a computer. Connected, a small sparkle sits at the top right of the word "Journeys" (`AiMark`, the title's ink; green for the 6 s after it connects) and as a disc in the computer's bar (`AiSpark`). The call to action is a small window over Journeys (`Ask` in `ConnectAiHost`, `openAsk`): once per opening of Roam, the first three openings, only for someone with journeys who has never connected; a brand-new person still gets the photo card. The box opens on "Which AI do you use?" (`PICK_AI`: Claude, ChatGPT, Muse, Another AI as plain lines), then that AI's three steps titled "Connect <AI>" (`stepFor`), with Change AI and Need help? under them. Profile has one plain "Connected AI ›" row in its own box above Sign out. Turned down on the way, do not re-propose: the sparkle as a disc among the phone's header buttons; any bar above the journeys (white, navy, photo, closable); a line under the journeys, shimmering or not ("a laundry list at the bottom"); on Profile a row among the facts, a bar, a badge under his name, a sparkle beside his name or in the corner, a photo card, and a separate list page of AIs; in the box a row of AI name buttons and a dropdown. Mock for him on the real screen run locally, not a drawn copy ("your mock up isn't true to the actual app"), and look at customer apps, not developer ones, for how others solved it (Todoist's help page gave the plain list).
- **His signature on admin emails (31 Dec 2026).** `src/lib/mail/signature.ts` holds his own Outlook signature, copied from the "Roam" signature Outlook keeps on his computer (`%APPDATA%\Microsoft\Signatures\Roam.htm`); its picture is `public/mail/roam-icon.png`, served from planwithroam.com. Never redraw or reword it: if he changes it in Outlook, copy the new file's table and picture. It goes on all three: outreach (`outreachHtml`: his words, the signature, then the opt-out line under it; sent as HTML through `sendFromMailbox`, while the `admin_outreach` record stays plain words), a reply from the mailbox (`replyInMailbox` now sends an HTML body, not Graph's `comment`), and an approved message by email (`adminMail`, in place of "Brennan, Roam"). Each connector preview carries `signature: "Included: his "Roam" signature…"`. Not yet seen in a real inbox: whether a mailbox reply still quotes the email it answers, and how it looks in Gmail and Outlook.
- **Admin tables sort by column (31 Dec 2026).** On a computer, a click on any People or Trips heading sorts by it and a second click flips it, with an arrow on the heading; rules in `src/lib/admin/sortRows.ts` (`PEOPLE_SORT`, `TRIPS_SORT`, one entry per column in the order the table draws them, so a new column needs one too). Rows with nothing in the column go last both ways. The sort is the list's own state: it resets when the list changes, and on Trips choosing from "Sort by" clears it. The open row is still kept at the top. The phone lists have no columns and no sort.
- **The admin stays current, and Back stays inside it (1 Jan 2027, from his phone).** The admin used to read everything once, when it opened, and the home-screen app has no pull-down. Now `GET /api/admin/snapshot` (the page's own `loadAdmin`) is read again on coming back to the admin when the screen is 30 s old, on a pull down from the top on a phone, and on a tap on "Updated 2:14 pm" in the computer's bar; rules in `src/lib/admin/refresh.ts`. On a phone the time is a pill shown for two seconds after a refresh, never a line of its own: `main` and the Messages page are sized `100vh - 52px`, so anything in the flow under the bar pushes them off the screen. A read never runs while he is typing, and one that began before he changed something is dropped (`writes`). Back: each step (a tab, a list opened from the Dashboard, a person's or trip's window, a message on a phone) is an entry in the browser's history that holds the whole place (`src/lib/admin/place.ts`), so `popstate` just puts that place on screen; moving along a row of lists only rewrites the entry. Tapping the tab underneath goes back instead of adding a step; a window's ✕ steps back past every window over it. Anything new that opens over the admin should push a place the same way, or Back will skip it. Tests: `AdminApp.back.test.tsx`.
- **Clutter audit of the phone, 1 Jan 2027 (24 screens, his pick of three cuts).** Gone: the "Any time" label above a day's untimed stops (each row says "Set time"); on Guides the sentence explaining what a guide is and the file name under each title (now just "116 tours"); Copy a trip's heading no longer repeats the name ("Copy to new dates"). Offered and NOT picked, so leave them: the calendar tile on an empty day, and the paragraph above the shared link's sign-in button. Budget and Where to stay were not audited (not in the phone viewer).
- **A trip's window shows its Recent activity (1 Jan 2027, his ask, shown on the made-up admin first).** The same lines as a person's window, each saying who ("Ana planned for 16 minutes", "Ana's AI changed the plan"), plus Trip created, Shared with N people, Booking uploaded. `loadTripActivity` (lib/admin/activityLoad) reads by `trip_id`; `RawActivity.people` set = a trip's activity, and `activityDays` then names people and leaves the trip's name out. Route: `/api/admin/activity?about=<trip>`. No visits or opens there: those aren't kept per trip.
- **The email chain in admin Messages (1 Jan 2027).** `readMailbox` now reads the words of Sent Items too; `MailIn.replies` is what the mailbox sent in the same thread, and `allMessages` turns each into a sent email (`fromBox`) in that person's conversation and in Sent, once, skipping one already kept as a Roam message within 3 minutes. `mailHtml` returns null for `fromBox`: never redraw a mailbox email as a Roam one. Still to do, his standard is classic Outlook: a conversation as an expandable group in the list (mock first).
- **Waiting emails are navy, not orange (1 Jan 2027):** "it reads as some error or issue". In Messages the unanswered bar, subject, folder count and the tab's count are ink; orange stays only for bounced and marked-as-spam.
- **Conversations in admin Messages, as classic Outlook (1 Jan 2027; checked against his own Outlook, opened on his computer).** On a computer, in date order, outside Drafts: one row per conversation (`convKey` / `convOf` in lib/admin/messages: one person's emails on one subject with Re:/Fw: aside, or their Help chat about one trip; anything else stands alone). A plain arrow at the far left (`.g-car`, no count) opens every message under it (`.g-kid`, slightly indented, the newest included); his own are grey italic with "Sent Items" where the date goes. The reading side then shows only the clicked message. The phone, Drafts and any other sort keep the plain list and the "Conversation with" list on the right. `.g-sub` is the FOLDER list's class (padding with !important): never reuse it for a row. Not done: Outlook's second preview line on each row.
- **A list buys at most three photos from Google (1 Jan 2027, the Google bill; this wins over the "Place photos are fetched from Google ONCE" lines above wherever they differ).** December: 3,214 places had photos bought and 857 were ever saved, so 73% of the spend was on places that only appeared in a list. Now: a ROW in a list (map search, Find's results, a stay search) shows a copy we already hold and otherwise its plain tile: `/api/places/photos?kept=1`, `keptPhotos` / `keptThumbs` in `app/api/places/photo/store.ts`, which never ask Google. A place someone OPENS (`PlacePanel`, `StayCardSheet`, through `hooks/usePlacePhotos`) or saves buys its cover; the second and third photos are bought one at a time when swiped to (`lib/places/photoSlides`; the card's `PlacePhotoGallery` the same through `mayLoad`). The warm route no longer buys anything and the gallery no longer calls it. `placeExtras` buys only when given a count (a pasted listing gives 1; the search gives none). `lib/places/listPhotos.test.ts` reads these files and fails if a list buys again; a new list must go through `kept=1`. Changed the same day at his word (plain tiles in every row would be "annoying for all the end users"): the top three rows of the map search's list may buy theirs (`LIST_PHOTOS`, `RowPhoto buy`); every row under them is `kept=1`. One search, 12 rows on screen, one place opened, no swipe: 14 photos bought before, 3 or 4 now.

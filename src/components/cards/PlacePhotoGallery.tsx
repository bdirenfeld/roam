"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { galleryUrls, indexesToWarm, MAX_GALLERY } from "@/lib/places/photoWarm";
import { isOwnCredit } from "@/lib/places/photoCredit";

/** Shape of one entry in places.details.photos (raw Google place_details). */
interface PlacePhoto {
  html_attributions?: string[];
}

// Fetched once per place and kept for the session — survives sheet close/reopen
// and router.push() navigations without a provider (same pattern as trip weather).
// Fails silently: the gallery degrades to the single cover it renders today.
const photosCache = new Map<string, PlacePhoto[]>();
// Our own copies of each slide (places.photo_cache), null where there is none
// yet. With a URL the <img> goes straight to storage: no hop through
// /api/places/photo, no redirect (5 Oct 2026, speed).
const urlsCache = new Map<string, (string | null)[]>();
// Places this session has already asked the server to copy in. The server
// also refuses a second warm for 30 days; this just saves the round trip.
const warmAsked = new Set<string>();

interface Props {
  /** places.id (uuid) — the only identifier the client ever sends for photos. */
  placeId: string;
  /** Whether the place is Google-enriched; skips the photo-count fetch when not. */
  hasGooglePhotos: boolean;
  fallbackLat: number | null;
  fallbackLng: number | null;
  title: string;
  height?: number;
  /** A tour's photo credit, "Name · CC BY 2.0" (5 Dec 2026): Commons photos must show it. */
  credit?: string | null;
}

function mapboxFallbackUrl(lat: number | null, lng: number | null): string | null {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  const la = lat ?? 41.9028;
  const ln = lng ?? 12.4964;
  const zoom = lat != null ? 15 : 13;
  return `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/${ln},${la},${zoom},0/800x400@2x?access_token=${token}`;
}

/**
 * Swipeable photo hero for the card bottom sheet, driven by details.photos on
 * the place row. Native CSS scroll-snap — no carousel dependency. Images load
 * lazily (visible + one ahead) through the server-side photo proxy, so opening
 * a card never fires all ten Google photo requests at once.
 * Zero or one photo → a single static cover, exactly as before.
 */
/** How many photos past the one in view are already loading. */
export const LOOKAHEAD = 2;

export default function PlacePhotoGallery({
  credit: coverCredit,
  placeId,
  hasGooglePhotos,
  fallbackLat,
  fallbackLng,
  title,
  height = 220,
}: Props) {
  const [photos, setPhotos] = useState<PlacePhoto[] | null>(
    () => (hasGooglePhotos ? photosCache.get(placeId) ?? null : [])
  );
  const [activeIndex, setActiveIndex] = useState(0);
  // Highest index allowed to render a real <img>: the active slide + LOOKAHEAD.
  // Monotonic — already-loaded slides stay loaded. Two ahead, not one (3 Oct 2026,
  // speed): a swipe comes about a second after the last, and a photo Roam hasn't
  // stored yet takes about that long, so one ahead was still loading when it came
  // into view. Not more: each uncached photo is a paid Google request.
  const [eagerUpTo, setEagerUpTo] = useState(LOOKAHEAD);
  const [coverFailed, setCoverFailed] = useState(false);
  const [urls, setUrls] = useState<(string | null)[] | null>(() => urlsCache.get(placeId) ?? null);
  // True while the server copies this gallery in. Slides with no copy yet
  // wait for it rather than each paying Google through /api/places/photo
  // alongside — except the cover and the slide actually in view.
  const [warming, setWarming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasGooglePhotos || photosCache.has(placeId)) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("places")
      .select("photos:details->photos, photo_cache")
      .eq("id", placeId)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (error) {
            console.error("Failed to load place photos", error.message);
            return; // stay on the single cover
          }
          const list = Array.isArray(data?.photos) ? (data.photos as PlacePhoto[]).slice(0, MAX_GALLERY) : [];
          const cached = galleryUrls(data?.photo_cache, list.length);
          photosCache.set(placeId, list);
          urlsCache.set(placeId, cached);
          if (!cancelled) { setPhotos(list); setUrls(cached); }
          // First open of this gallery: have the server copy every photo
          // still missing, in one go, so the first swipe is already ours.
          if (indexesToWarm(data?.photo_cache, list.length).length === 0 || warmAsked.has(placeId)) return;
          warmAsked.add(placeId);
          if (!cancelled) setWarming(true);
          fetch("/api/places/photo/warm", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ place_id: placeId }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((j: { urls?: (string | null)[] } | null) => {
              if (!Array.isArray(j?.urls)) return;
              // Keep any copy we already had if the answer lacks it.
              const next = j.urls.map((u, i) => u ?? cached[i] ?? null);
              urlsCache.set(placeId, next);
              if (!cancelled) setUrls(next);
            })
            .catch(() => {}) // slides fall back to /api/places/photo
            .finally(() => { if (!cancelled) setWarming(false); });
        },
        (err: unknown) => console.error("Failed to load place photos", err),
      );
    return () => { cancelled = true; };
  }, [placeId, hasGooglePhotos]);

  const count = photos?.length ?? null;
  const srcFor = (i: number) => urls?.[i] ?? `/api/places/photo?place_id=${placeId}&index=${i}`;
  // While the warm is out, a slide with no copy waits (grey) unless it is the
  // cover or the one being looked at.
  const mayLoad = (i: number) => i === 0 || i === activeIndex || !warming || Boolean(urls?.[i]);

  // ── Single cover — photo-less, un-enriched, or count still unknown ──
  if (count === null || count <= 1) {
    const fallback = mapboxFallbackUrl(fallbackLat, fallbackLng);
    const src = coverFailed ? fallback : srcFor(0);
    return (
      <div style={{ height }} className="relative w-full bg-gray-100 flex-shrink-0">
        {coverCredit && !coverFailed && (
          <span data-testid="photo-credit" className="absolute bottom-2 left-2 z-10 max-w-[60%] truncate text-[9px] leading-none text-white/80" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}>© {coverCredit}</span>
        )}
        {src && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={title}
            className="w-full h-full object-cover"
            onError={() => setCoverFailed(true)}
          />
        )}
      </div>
    );
  }

  // ── Swipeable gallery ──
  // The credit is dropped when it is only the place's own name — the business
  // uploaded the photo and the title says it again right below (6 Oct 2026).
  // A photographer's credit stays.
  const credit = photos?.[activeIndex]?.html_attributions?.[0] ?? null;
  const attribution = credit && !isOwnCredit(credit, title) ? credit : null;

  // Buttons and arrow keys drive the *existing* scroll-snap container rather
  // than a transform carousel, so pointer, keyboard and native swipe all move
  // the same element and stay in sync. activeIndex is owned by onScroll alone:
  // a smooth scroll the browser cancels (e.g. the map pin popup reflowing
  // during a fly-to animation) then leaves counter and strip consistent
  // instead of desynced. eagerUpTo still advances optimistically, preserving
  // the visible + 1 load contract for every input.
  const currentSlide = () => {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return activeIndex;
    return Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth));
  };
  const goTo = (target: number) => {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;
    const next = Math.max(0, Math.min(count - 1, target));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setEagerUpTo((n) => Math.max(n, next + LOOKAHEAD));
  };

  // Controls must paint above CardBottomSheet's gradient overlay (z 20) and
  // drag handle (z 21), and a tap on one must not arm the sheet's
  // drag-to-dismiss — hence the touchstart stop on every control.
  const controlZ = { zIndex: 22 };
  const swallowTouch = (e: React.TouchEvent) => e.stopPropagation();

  return (
    <div className="relative w-full flex-shrink-0" style={{ height }}>
      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-label={`${title} photos`}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el || el.clientWidth === 0) return;
          const idx = Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth));
          setActiveIndex(idx);
          setEagerUpTo((n) => Math.max(n, idx + LOOKAHEAD));
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault(); // native arrow scroll nudges by pixels, not by slide
          goTo(currentSlide() + (e.key === "ArrowRight" ? 1 : -1));
        }}
        className="flex h-full overflow-x-auto overflow-y-hidden overscroll-x-contain snap-x snap-mandatory [&::-webkit-scrollbar]:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
        style={{ scrollbarWidth: "none" }}
      >
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="w-full h-full flex-shrink-0 snap-start bg-gray-100">
            {i <= eagerUpTo && mayLoad(i) && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={srcFor(i)}
                alt={`${title} — photo ${i + 1} of ${count}`}
                className="w-full h-full object-cover"
                draggable={false}
              />
            )}
          </div>
        ))}
      </div>

      {/* Google photographer credit for the photo in view */}
      {attribution && (
        <div
          className="absolute bottom-2 left-2 z-10 max-w-[35%] truncate text-[9px] leading-none text-white/70 [&_a]:text-white/70 [&_a]:no-underline"
          style={{ textShadow: "0 1px 2px rgba(0,0,0,0.4)" }}
          dangerouslySetInnerHTML={{ __html: attribution }}
        />
      )}

      {/* No "2/10" counter (6 Oct 2026, designer audit): the arrows and the
          swipe page the photos, and a number on the picture was one more thing
          standing between him and the place. Dots stay for a handful. */}

      {/* Dot indicators — the wrapper is click-through so it never eats a swipe */}
      <div
        className="absolute bottom-2 left-0 right-0 flex justify-center gap-1 pointer-events-none"
        style={controlZ}
      >
        {/* Ten dots and a "1/10" counter said the same thing twice (Essential
            audit, 15 Sept 2026). Dots for a handful; past that the arrows alone
            (the counter went 6 Oct 2026). */}
        {Array.from({ length: count > 5 ? 0 : count }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            onTouchStart={swallowTouch}
            aria-label={`Photo ${i + 1}`}
            aria-current={i === activeIndex}
            className={`pointer-events-auto rounded-full transition-all ${
              i === activeIndex ? "w-4 h-1.5 bg-white" : "w-1.5 h-1.5 bg-white/50"
            }`}
          />
        ))}
      </div>

      {/* Prev arrow */}
      {activeIndex > 0 && (
        <button
          type="button"
          onClick={() => goTo(currentSlide() - 1)}
          onTouchStart={swallowTouch}
          aria-label="Previous photo"
          className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/25 backdrop-blur-sm flex items-center justify-center"
          style={controlZ}
        >
          <svg width="12" height="12" viewBox="0 0 256 256" fill="white">
            <path d="M165.66,202.34a8,8,0,0,1-11.32,11.32l-80-80a8,8,0,0,1,0-11.32l80-80a8,8,0,0,1,11.32,11.32L91.31,128Z" />
          </svg>
        </button>
      )}

      {/* Next arrow */}
      {activeIndex < count - 1 && (
        <button
          type="button"
          onClick={() => goTo(currentSlide() + 1)}
          onTouchStart={swallowTouch}
          aria-label="Next photo"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/25 backdrop-blur-sm flex items-center justify-center"
          style={controlZ}
        >
          <svg width="12" height="12" viewBox="0 0 256 256" fill="white">
            <path d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z" />
          </svg>
        </button>
      )}
    </div>
  );
}

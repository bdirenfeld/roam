import type { CardType } from "@/types/database";

export const PIN_COLORS: Record<CardType, string> = {
  logistics: "#111827",
  activity:  "#0D9488",
  food:      "#7C3AED",
};

// Each icon returns SVG child elements for a 24×24 viewBox.
const ICONS: Record<string, (c: string) => string> = {
  // Logistics
  hotel: (c) =>
    `<path d="M3 7v13M3 13h18M21 20V7M3 10h6a2 2 0 000-4H3" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  flight_arrival: (c) =>
    `<path d="M21 17H3M19 9l-7 4.5-3-1-4-1-1 2.5 4 1 7 4.5 3.5-.5L23 12" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  flight_departure: (c) =>
    `<path d="M21 17H3M5 9l7 4.5 3-1 4-1 1 2.5-4 1-7 4.5-3.5-.5L1 12" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  transit: (c) =>
    `<rect x="3" y="5" width="18" height="14" rx="2" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M3 10h18M8 19v2M16 19v2" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/><circle cx="8" cy="15" r="1.5" fill="${c}"/><circle cx="16" cy="15" r="1.5" fill="${c}"/>`,
  port: (c) =>
    `<circle cx="12" cy="5" r="2.2" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M12 7.2V21M8 11h8M4.5 13.5c0 4.2 3.4 7.5 7.5 7.5s7.5-3.3 7.5-7.5" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  grocery: (c) =>
    `<path d="M3 4h2l2 11h12l2-8H7" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="9" cy="19" r="1.5" fill="${c}"/><circle cx="17" cy="19" r="1.5" fill="${c}"/>`,
  medical: (c) =>
    `<rect x="3" y="7" width="18" height="13" rx="2" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M12 11v5M9.5 13.5h5" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  transportation: (c) =>
    `<rect x="3" y="5" width="18" height="14" rx="2" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M3 10h18M8 19v2M16 19v2" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/><circle cx="8" cy="15" r="1.5" fill="${c}"/><circle cx="16" cy="15" r="1.5" fill="${c}"/>`,
  transfer: (c) =>
    `<rect x="3" y="9" width="18" height="9" rx="1.5" stroke="${c}" stroke-width="1.8" fill="none"/><circle cx="7.5" cy="18" r="2" fill="${c}"/><circle cx="16.5" cy="18" r="2" fill="${c}"/><path d="M3 13h18" stroke="${c}" stroke-width="1.8" fill="none"/>`,
  // Activity
  hosted: (c) =>
    `<path d="M7 21v-9l5-4 5 4v9M1 21h22M10 21v-4h4v4" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  self_directed: (c) =>
    `<circle cx="12" cy="5" r="2.5" fill="${c}"/><path d="M12 8.5V14m0-5.5l-3 4.5m3-4.5l3 4.5M9.5 19l2.5-5 2.5 5" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  guided: (c) =>
    `<circle cx="12" cy="12" r="9" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M16 8l-3 6.5-5.5 2 2-5.5z" fill="${c}"/>`,
  wellness: (c) =>
    `<path d="M12 22C12 22 3 17 3 10a9 9 0 0118 0c0 7-9 12-9 12z" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M9 10a3 3 0 006 0" stroke="${c}" stroke-width="1.4" fill="none"/>`,
  event: (c) =>
    `<path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" fill="${c}"/>`,
  // challenge is retired from the picker (races → event, climbs → self_directed)
  // but stays here so legacy cards keep their pin.
  challenge: (c) =>
    `<path d="M14 2L5 15h7l-2 7 10-13h-7z" fill="${c}"/>`,
  // A day camp: a pennant (27 Sep 2026).
  camp: (c) =>
    `<path d="M5 21V3" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M5 4h12l-3 4 3 4H5z" fill="${c}"/>`,
  beach: (c) =>
    `<path d="M4 12a8 8 0 0 1 16 0z" fill="${c}"/><path d="M12 12l3 9M3 21h18" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  // Food
  restaurant: (c) =>
    `<path d="M17 3v18M11 3v5a4 4 0 01-8 0V3m4 0v5" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  fine_dining: (c) =>
    `<path d="M17 3v18M11 3v5a4 4 0 01-8 0V3m4 0v5" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  coffee: (c) =>
    `<path d="M6 8h12l-2 10H8L6 8zm12 0h2a2 2 0 000-4h-2" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  coffee_dessert: (c) =>
    `<path d="M6 8h12l-2 10H8L6 8zm12 0h2a2 2 0 000-4h-2" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  dessert: (c) =>
    `<path d="M12 2a7 7 0 00-7 7c0 3.87 7 13 7 13s7-9.13 7-13a7 7 0 00-7-7z" stroke="${c}" stroke-width="1.8" fill="none"/><path d="M9 9a3 3 0 006 0" stroke="${c}" stroke-width="1.4" fill="none"/>`,
  bar: (c) =>
    `<path d="M5 4h14L12 13v7M8 20h8" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  cocktail_bar: (c) =>
    `<path d="M5 4h14L12 13v7M8 20h8" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  street_food: (c) =>
    `<path d="M5 7h14M9 7L10 4h4l1 3M7 7l2 13h6l2-13" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  drinks: (c) =>
    `<path d="M5 3l2 8h10l2-8H5zm6 8v9m-3 2h6" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
};

// The 18 Nov 2026 kinds borrow their nearest sibling's pin drawing.
const PIN_ALIAS: Record<string, string> = {
  bakery: "dessert", market: "grocery", shopping: "grocery", museum: "guided", hike: "self_directed",
  park: "self_directed", zoo: "self_directed", theme_park: "event", festival: "event",
  car_rental: "transfer", pharmacy: "medical", hospital: "medical",
};

function getIcon(subType: string | null | undefined, color: string): string {
  if (subType && !ICONS[subType] && PIN_ALIAS[subType]) subType = PIN_ALIAS[subType];
  if (subType && ICONS[subType]) return ICONS[subType](color);
  return `<circle cx="12" cy="12" r="4" fill="${color}"/>`;
}

/**
 * Returns an HTML string for a Material Symbols icon span.
 * Inherits color from the parent element via `currentColor` unless overridden.
 * Used for card surface icons in the day view timeline.
 */
export function getMaterialIconHTML(
  subType: string | null | undefined,
  size = 16,
): string {
  const name = (subType && MATERIAL_ICONS[subType]) || "place";
  return (
    `<span class="material-symbols-outlined" style="` +
    `font-size:${size}px;` +
    `line-height:1;` +
    `display:block;` +
    `user-select:none;` +
    `font-variation-settings:'FILL' 1,'wght' 400,'GRAD' 0,'opsz' 20;` +
    `">${name}</span>`
  );
}

/** A named glyph drawn like getMaterialIconHTML draws a sub_type's (10 Nov 2026: a typed note's kind). */
export function getGlyphHTML(name: string, size = 16): string {
  return (
    `<span class="material-symbols-outlined" style="font-size:${size}px;line-height:1;display:block;user-select:none;` +
    `font-variation-settings:'FILL' 1,'wght' 400,'GRAD' 0,'opsz' 20;">${name}</span>`
  );
}

/**
 * Standalone icon SVG — 24×24 viewBox, no pin shape.
 * Used for popup rows and legend items.
 */
export function getIconSVG(
  subType: string | null | undefined,
  color: string,
  size = 16,
): string {
  return (
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">` +
    getIcon(subType, color) +
    `</svg>`
  );
}

/**
 * Returns an SVG string for a circular 28×28 map pin.
 * Filled circle for "in_itinerary"; outlined (white fill + colored stroke) for "interested".
 */
export function makePinSVG(
  type: CardType,
  subType: string | null | undefined,
  status: string,
  label?: string,
): string {
  const baseColor = PIN_COLORS[type];
  const outlined  = status === "interested";
  const iconColor = outlined ? baseColor : "white";
  const circleFill   = outlined ? "white" : baseColor;
  const circleStroke = outlined ? baseColor : "none";
  const strokeWidth  = outlined ? 2 : 0;

  let inner: string;
  if (label !== undefined) {
    inner = `<text x="14" y="14" text-anchor="middle" dominant-baseline="middle"
      font-family="Inter,system-ui,sans-serif" font-size="10" font-weight="700"
      fill="${iconColor}">${label}</text>`;
  } else {
    // Scale 24×24 icon into 18×18 area starting at (5,5); scale = 18/24 = 0.75
    inner = `<g transform="translate(5,5) scale(0.75)">${getIcon(subType, iconColor)}</g>`;
  }

  return (
    `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">` +
    `<circle cx="14" cy="14" r="12" fill="${circleFill}" stroke="${circleStroke}" stroke-width="${strokeWidth}"/>` +
    inner +
    `</svg>`
  );
}

// ── Material Symbols icon names per sub-type ─────────────────
export const MATERIAL_ICONS: Record<string, string> = {
  // Activity
  guided:           "tour",
  hosted:           "tour",
  wellness:         "spa",
  event:            "event",
  challenge:        "directions_run",
  beach:            "beach_access",
  camp:             "flag",
  self_directed:    "directions_walk",
  // Food
  restaurant:       "restaurant",
  fine_dining:      "restaurant",
  street_food:      "lunch_dining",
  coffee:           "coffee",
  coffee_dessert:   "coffee",
  dessert:          "icecream",
  bar:              "local_bar",
  cocktail_bar:     "local_bar",
  drinks:           "local_bar",
  // Logistics
  hotel:            "hotel",
  flight_arrival:   "flight_land",
  flight_departure: "flight_takeoff",
  transit:          "directions_transit",
  port:             "anchor",
  cruise:           "directions_boat",
  // A travel leg shows how you go, not just "transit" (10 Nov 2026, lib/travel/leg iconSubType).
  leg_drive:        "directions_car",
  leg_bus:          "directions_bus",
  leg_train:        "train",
  leg_ferry:        "directions_boat",
  grocery:          "local_grocery_store",
  pet_care:         "pets",
  medical:          "medical_services",
  // 18 Nov 2026 kinds
  hospital:         "local_hospital",
  pharmacy:         "local_pharmacy",
  car_rental:       "car_rental",
  bakery:           "bakery_dining",
  market:           "storefront",
  shopping:         "shopping_bag",
  museum:           "museum",
  hike:             "hiking",
  park:             "park",
  zoo:              "cruelty_free",
  theme_park:       "attractions",
  festival:         "event",
};

/** Glyphs used outside MATERIAL_ICONS: the fallback, a note card, the day map's hotel. */
// The travel leg's mode glyphs (7 Oct 2026, lib/travel/leg LEG_MODE_GLYPH).
const OTHER_GLYPHS = ["place", "edit_note", "hotel", "directions_car", "directions_bus", "train", "directions_boat",
  // The card sheet's grey row glyphs (16 Nov 2026, phone sweep): the stay rows, the
  // detail rows' emoji drawn as glyphs (detail/FieldRow GLYPH), the add sheet's pills.
  "key", "luggage", "chevron_right", "schedule", "payments", "alarm", "timer", "flight_land", "flight_takeoff",
  "flight", "confirmation_number", "door_front", "location_on", "apartment", "local_taxi", "tag",
  "airline_seat_recline_normal", "spa", "account_balance", "stadium", "flag", "tour", "restaurant",
  "radio_button_unchecked",
  // The map pin popup's doors and recommender line (16 Nov 2026).
  "directions", "language", "call", "thumb_up", "expand_less",
  // A travel card's legs (28 Nov 2026, lib/travel/ways): tram and metro rides.
  "tram", "subway",
  // A stay's booking terms (12 Dec 2026, detail/HotelDetail): cancel-by and what the booking includes.
  "event_available", "room_service"];

/**
 * The Material Symbols stylesheet with ONLY Roam's glyphs and ONLY the axis
 * values Roam sets (opsz 20, wght 400, GRAD 0; FILL 0 and 1). The whole family
 * was a 4.0 MB font on every first visit, about 4 s on 4G (speed baseline,
 * 3 Oct 2026). Google wants icon_names sorted and comma-separated. Any glyph
 * added to the app must be in MATERIAL_ICONS or OTHER_GLYPHS, or it shows as a word.
 */
export function materialFontUrl(): string {
  const names = Array.from(new Set([...Object.values(MATERIAL_ICONS), ...OTHER_GLYPHS])).sort();
  return `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20,400,0..1,0&icon_names=${names.join(",")}&display=block`;
}

/**
 * Creates a DOM-based map pin using Material Symbols icons (Google Maps style).
 * A 28px circle with a centered 16px icon, white border, drop shadow.
 * Use this for the full map view; DayMap keeps using makePinElement.
 */
export function makeMaterialPinElement(
  type: CardType,
  subType: string | null | undefined,
  status: string,
  hasRecommendation?: boolean,
  colorOverride?: string,
): PinElements {
  const baseColor = colorOverride ?? PIN_COLORS[type];
  const iconName  = (subType && MATERIAL_ICONS[subType]) || "place";
  const isPlaced  = status === "in_itinerary";

  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:relative;width:32px;height:32px;cursor:pointer;";

  const inner = document.createElement("div");
  inner.style.cssText =
    "width:32px;height:32px;" +
    "border-radius:50%;" +
    `background:${isPlaced ? baseColor : "white"};` +
    `border:2px solid ${isPlaced ? "white" : baseColor};` +
    "display:flex;align-items:center;justify-content:center;" +
    "box-shadow:0 2px 4px rgba(0,0,0,0.25);" +
    "transition:transform 150ms ease;" +
    "transform-origin:50% 50%;";

  const icon = document.createElement("span");
  icon.className = "material-symbols-outlined";
  icon.style.cssText =
    `color:${isPlaced ? "white" : baseColor};` +
    "font-size:16px;" +
    "line-height:1;" +
    "display:block;" +
    "user-select:none;" +
    "font-variation-settings:'FILL' 1,'wght' 400,'GRAD' 0,'opsz' 20;";
  icon.textContent = iconName;

  inner.appendChild(icon);

  inner.addEventListener("mouseenter", () => {
    if (inner.dataset.selected !== "1") inner.style.transform = "scale(1.15)";
  });
  inner.addEventListener("mouseleave", () => {
    if (inner.dataset.selected !== "1") inner.style.transform = "";
  });

  wrapper.appendChild(inner);

  if (hasRecommendation) {
    const badge = document.createElement("div");
    badge.style.cssText =
      "position:absolute;top:-3px;right:-3px;" +
      "width:13px;height:13px;" +
      "border-radius:50%;" +
      "background:white;" +
      "display:flex;align-items:center;justify-content:center;" +
      "box-shadow:0 1px 2px rgba(0,0,0,0.25);" +
      "line-height:0;" +
      "color:#1A1A2E;" +
      "pointer-events:none;";
    // Material's thumb_up, at the size the disc allows. currentColor so the
    // ink follows the disc's colour rather than being set twice.
    badge.innerHTML =
      '<svg viewBox="0 0 24 24" width="8.5" height="8.5" fill="currentColor" aria-hidden="true">' +
      '<path d="M2 21h3V9H2v12zm19.7-10.4c0-.9-.7-1.6-1.6-1.6h-5.1l.8-3.7v-.3c0-.4-.1-.7-.4-1L14.6 3 8.9 8.8' +
      'c-.3.3-.5.7-.5 1.2v9c0 .9.7 1.6 1.6 1.6h7.2c.7 0 1.3-.4 1.5-1l2.4-5.7c.1-.2.1-.4.1-.6v-2.7z"/></svg>';
    wrapper.appendChild(badge);
  }

  return { wrapper, inner };
}

export interface PinElements {
  /** Passed to Mapbox Marker({ element }). Mapbox writes its translate() here — never set transform on this. */
  wrapper: HTMLDivElement;
  /** Visual layer — safe to apply tap/hover scale here independently. */
  inner: HTMLDivElement;
}

/**
 * Creates a DOM element pair for use as a Mapbox custom marker.
 *
 * Hover/tap bug fix: Mapbox applies transform:translate(x,y) directly to the
 * element passed as `element`. If we set transform:scale() on the same element,
 * it wipes out the translate and the pin flies to (0,0). The wrapper/inner
 * split keeps Mapbox's positioning on the wrapper and visual effects on inner.
 */
export function makePinElement(
  type: CardType,
  subType: string | null | undefined,
  status: string,
  opts?: { label?: string; onClick?: (e: MouseEvent) => void },
): PinElements {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:28px;height:28px;cursor:pointer;";

  const inner = document.createElement("div");
  inner.style.cssText =
    "width:28px;height:28px;" +
    "transition:transform 120ms ease;" +
    "transform-origin:50% 50%;";
  inner.innerHTML = makePinSVG(type, subType, status, opts?.label);

  inner.addEventListener("mouseenter", () => {
    inner.style.transform = "scale(1.2)";
  });
  inner.addEventListener("mouseleave", () => {
    // Let external selection state override if set
    if (inner.dataset.selected !== "1") inner.style.transform = "";
  });

  if (opts?.onClick) {
    inner.addEventListener("click", (e) => { e.stopPropagation(); opts.onClick!(e); });
  }

  wrapper.appendChild(inner);
  return { wrapper, inner };
}

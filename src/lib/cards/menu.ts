// ── What a card's ⋯ menu offers (6 Dec 2026, mock approved) ───────────────
// Brennan: "for some of the cards the menu in there isn't applicable".
//   - Booked only where something is booked: a tour, a restaurant, a stay, a
//     flight, a rental car, a cruise, and a train or ferry between places.
//     Never a grocery, pharmacy, clinic, hospital, pet care or a drive.
//   - Move to day / Repeat on other days / Take off this day (computer only):
//     none on a flight, stay or rental car (the booking sets the date; moving
//     one would make the boarding pass or check-out wrong); no Repeat on a tour.
//   - Change type is gone from flights and rental cars (CardBottomSheet).

export interface MenuCard {
  placeType: string | null | undefined;
  subType: string | null | undefined;
  /** A travel leg between two places, and its mode when it has one. */
  leg: boolean;
  legMode: string | null;
  flight: boolean;
  car: boolean;
  /** A stay: a hotel, or any card with a check-out. */
  stay: boolean;
  cruise: boolean;
}

const BOOKED_LOGISTICS = new Set(["hotel", "flight_arrival", "flight_departure", "car_rental", "port"]);

export function canMarkBooked(c: MenuCard): boolean {
  if (c.leg) return c.legMode === "train" || c.legMode === "ferry";
  if (c.flight || c.car || c.stay || c.cruise) return true;
  if (c.placeType === "activity") return c.subType === "guided";
  if (c.placeType === "food") return c.subType === "restaurant";
  if (c.placeType === "logistics") return BOOKED_LOGISTICS.has(c.subType ?? "");
  return false;
}

export function dayActions(c: MenuCard): { move: boolean; repeat: boolean; takeOff: boolean } {
  if (c.flight || c.stay || c.car || c.cruise) return { move: false, repeat: false, takeOff: false };
  const tour = !c.leg && c.placeType === "activity" && c.subType === "guided";
  return { move: true, repeat: !tour, takeOff: true };
}

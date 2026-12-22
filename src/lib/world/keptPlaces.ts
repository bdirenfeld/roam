// The world map's page is fetched ahead and kept up to a minute (hooks/useFreshPage), so a place
// saved or removed since would be missing on reopening. What the screen last showed wins over a
// page fetched before it (22 Dec 2026).
import type { BeenWithPlace, WishWithPlace } from "@/components/world/WorldMap";

interface Kept { userId: string | null; wishlist: WishWithPlace[]; been: BeenWithPlace[]; at: number }
let kept: Kept | null = null;
/** The change shows a moment before the server has it. */
const SAVING_MS = 3000;

export function keepPlaces(userId: string | null, wishlist: WishWithPlace[], been: BeenWithPlace[], at = Date.now()): void {
  kept = { userId, wishlist, been, at };
}
export function keptPlaces(userId: string | null, servedAt: number): Kept | null {
  return kept && kept.userId === userId && kept.at + SAVING_MS > servedAt ? kept : null;
}

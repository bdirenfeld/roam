/**
 * Where to stay, by the same path the journey menu's Stay tile used (25 Sep
 * 2026): the phone's Map screen opens the sheet from ?stays=1; a computer has
 * no Map tab, so the panel opens over the Plan's map. The menu picked by its
 * variant, which is the md breakpoint (768px): JourneyHeader below it, the
 * DesktopMasthead above.
 */
export function whereToStayHref(tripId: string, desktop: boolean): string {
  return `/trips/${tripId}${desktop ? "/plan" : "/map"}?stays=1`;
}

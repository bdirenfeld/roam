// Where the example trips keep a visitor's changes (sessionStorage, this tab only), one key per
// example. The landing page's Start over button clears them, so they live apart from the demo's data.
// v6 (1 Dec 2026): both examples in one set of tables, photos served live.

/** The example trips, in the order the front page shows them. `id` is the trip's id in the demo. */
export const EXAMPLES = [
  { key: 'paris', id: 'landing-sample' },
  { key: 'italy', id: 'landing-italy' },
  { key: 'cruise', id: 'landing-cruise' },
  { key: 'japan', id: 'landing-japan' },
] as const;
export type ExampleKey = (typeof EXAMPLES)[number]['key'];

export const exampleStorageKey = (key: ExampleKey) => `roam-finished-demo-${key}-v6`;
/** Which example a trip id or ?trip= value means; Paris when it is neither. */
export function exampleOf(value: string | null | undefined): ExampleKey {
  return EXAMPLES.find((e) => e.key === value || e.id === value)?.key ?? 'paris';
}

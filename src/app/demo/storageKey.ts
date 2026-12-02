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

/** One copy of all four examples for the tab (v7, 1 Dec 2026: a copy per example went over sessionStorage's limit). */
// v8 (1 Dec 2026): copies saved before the end-time fix kept showing "no end yet". Bump this whenever the
// examples' data changes, or visitors who opened the demo earlier keep the old trips for the tab.
export const DEMO_STORAGE_KEY = 'roam-finished-demo-v8';
/** Keys from before v7, cleared by Start over. */
export const OLD_STORAGE_KEYS = ['roam-finished-demo-v7', 'roam-finished-demo-paris-v6', 'roam-finished-demo-italy-v6', 'roam-finished-demo-cruise-v6', 'roam-finished-demo-japan-v6', 'roam-finished-demo-paris-v5'];
/** Which example a trip id or ?trip= value means; Paris when it is neither. */
export function exampleOf(value: string | null | undefined): ExampleKey {
  return EXAMPLES.find((e) => e.key === value || e.id === value)?.key ?? 'paris';
}

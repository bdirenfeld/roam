/** Two wordings for each step, to see which gets people back (24 Dec 2026). Kept on each message (migration 042). */
export const WORDINGS = ["A", "B"] as const;
export type Wording = (typeof WORDINGS)[number];
/** Brennan changed the words before sending, so it counts for neither. */
export const OWN = "Own";
export const readWording = (v: unknown): string | null => (v === OWN || (WORDINGS as readonly unknown[]).includes(v) ? (v as string) : null);

/** Off until Brennan has read and approved the B wordings in `nextStep` (24 Dec 2026): until then everyone gets A. */
export const SECOND_WORDING_ON = false;

/** Always the same one for the same person and step; about half get each once the second wording is on. */
export function wordingFor(userId: string, step: string, both: boolean = SECOND_WORDING_ON): Wording {
  if (!both) return "A";
  let h = 2166136261;
  const key = `${step}|${userId}`;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  // The last bit alone follows the last letter: mix the high half in.
  return WORDINGS[((h ^ (h >>> 15)) >>> 3) & 1];
}

/** Saves with the wording; until migration 042 is in, the same row without it, so a message never fails for the sake of counting. */
export async function saveWithWording<R extends { wording: string | null }, E extends { code?: string } | null>(rows: R[], save: (rows: (R | Omit<R, "wording">)[]) => PromiseLike<{ error: E }>): Promise<{ error: E }> {
  const first = await save(rows);
  if (first.error?.code !== "PGRST204") return first;
  return save(rows.map((r) => { const rest: Omit<R, "wording"> & { wording?: unknown } = { ...r }; delete rest.wording; return rest; }));
}

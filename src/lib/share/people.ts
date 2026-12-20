// ── Who has a journey, as Settings lists it (9 Dec 2026) ───────────────────
// Each person once: joined guests by name, then anyone emailed who hasn't
// joined yet. With a few, every person is a row; from FOLD_AT up they fold
// into one row of faces — "16 people · 5 waiting" — that opens in place, so
// fifteen invites don't push the rest of Settings off the screen.

export interface SharePerson {
  key: string;
  /** Set for someone who joined: they can be removed. Null for an invite still out. */
  userId: string | null;
  email: string | null;
  label: string;
  state: string;
  joined: boolean;
  /** Can edit is on: they may change the plan (a cohost). */
  canEdit: boolean;
}

/** Guests at or above this many fold into one row. */
export const FOLD_AT = 3;

export function sharePeople(
  guests: { userId: string; name: string | null; email: string | null; canEdit?: boolean }[],
  invites: { email: string; sentAt: string; acceptedAt: string | null }[],
): SharePerson[] {
  return [
    ...guests.map((g) => ({ key: g.userId, userId: g.userId as string | null, email: g.email, label: g.name ?? g.email ?? "Guest", state: "Joined", joined: true, canEdit: !!g.canEdit })),
    ...invites
      .filter((inv) => !inv.acceptedAt && !guests.some((g) => g.email?.toLowerCase() === inv.email.toLowerCase()))
      .map((inv) => ({
        key: inv.email, userId: null, email: inv.email, label: inv.email, joined: false, canEdit: false,
        state: `Sent ${new Date(inv.sentAt).toLocaleDateString("en-CA", { day: "numeric", month: "short" })}`,
      })),
  ];
}

/** The folded row's words: everyone counting you, and how many haven't joined. */
export function peopleSummary(people: SharePerson[]): { label: string; waiting: string | null } {
  const waiting = people.filter((p) => !p.joined).length;
  return { label: `${people.length + 1} people`, waiting: waiting ? `${waiting} waiting` : null };
}

const FACES = ["#9A5B7A", "#5B7A3B", "#7A5B3B", "#3B7A7A", "#6B5B9A", "#9A6B3B"];
/** A face's colour, the same for a person every time. */
export function faceColour(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return FACES[h % FACES.length];
}

/** The letter on a face: a name's first letter, or an address's. */
export function faceLetter(label: string): string {
  return (label.trim()[0] ?? "?").toUpperCase();
}

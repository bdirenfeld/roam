// The small line icons that name the rows of Settings (9 Dec 2026), Plan a
// journey and Copy trip (23 Dec 2026), in place of the
// grey caps labels: the icon says what the row is, the words say what it holds.

const PATHS = {
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.8c1.9.7 3.2 2.5 3.5 5.2",
  flight: "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  bag: "M4 7h16v12H4zM9 7V5h6v2M4 12h16",
  badge: "M6 3h12v18H6zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 16h6",
  replan: "M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  pin: "M12 21s6.5-5.8 6.5-11a6.5 6.5 0 1 0-13 0c0 5.2 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z",
  ship: "M3.5 13h17l-2.2 6H5.7zM6.5 13V8.5h11V13M10 8.5V5h4v3.5",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
} as const;

export type GlyphName = keyof typeof PATHS;

export default function SettingsGlyph({ name }: { name: GlyphName }) {
  return (
    <span aria-hidden="true" className="w-6 mr-3.5 flex-shrink-0 flex justify-center">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeOpacity="0.7" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={PATHS[name]} />
      </svg>
    </span>
  );
}

/** A person's face: their letter on their colour. */
export function Face({ letter, colour, size = 24 }: { letter: string; colour: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="rounded-full flex items-center justify-center font-semibold text-white flex-shrink-0"
      style={{ width: size, height: size, background: colour, fontSize: 11, boxShadow: "0 0 0 2px #fff" }}
    >
      {letter}
    </span>
  );
}

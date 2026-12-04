import type { CSSProperties, ReactNode } from "react";

// 24×24 line drawings, stroked in the page's colours (see .edu in home.css).
const CAP = (
  <>
    <path d="M12 5L1.5 10 12 15l10.5-5z" />
    <path d="M6 12.3v4.2c1.6 1.6 3.6 2.3 6 2.3s4.4-.7 6-2.3v-4.2M22.5 10v5.5" />
  </>
);
const BOOK = <path d="M12 6.5C10 5 7 4.5 3 4.8v13.4c4-.3 7 .2 9 1.8 2-1.6 5-2.1 9-1.8V4.8c-4-.3-7 .2-9 1.7zM12 6.5V20" />;
const PENCIL = <path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 6.5l3.5 3.5" />;
const BULB = <path d="M9 17.5c0-2.6-3-3.9-3-7.8a6 6 0 0 1 12 0c0 3.9-3 5.2-3 7.8zM9.7 20.5h4.6" />;
const SET_SQUARE = <path d="M4 3.5V20h16.5zM8 13v3h3M4 8h1.8M4 12h1.8M8.5 20v-1.8M12.5 20v-1.8" />;
const ATOM = (
  <>
    <ellipse cx="12" cy="12" rx="10" ry="4" />
    <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    <circle cx="12" cy="12" r="1" />
  </>
);

interface Item {
  art: ReactNode;
  /** Position in the window; sizes are in the page's em, so they scale with it. */
  at: CSSProperties;
  size: number;
  tilt: number;
  /** One slow float, in seconds. */
  time: number;
  warm?: boolean;
}

// Kept to the window's edges and the free space right of the title.
const ITEMS: Item[] = [
  { art: CAP, at: { right: "11%", top: "5%" }, size: 7.5, tilt: 10, time: 17 },
  { art: "π", at: { right: "27%", top: "4%" }, size: 4, tilt: -10, time: 21, warm: true },
  { art: ATOM, at: { right: "1.2%", top: "27%" }, size: 5, tilt: 12, time: 23 },
  { art: PENCIL, at: { right: "2%", top: "55%" }, size: 4.2, tilt: 8, time: 19, warm: true },
  { art: "√x", at: { right: "1.5%", bottom: "8%" }, size: 3.6, tilt: -8, time: 22 },
  { art: BULB, at: { left: "1.5%", top: "20%" }, size: 4.6, tilt: -12, time: 20, warm: true },
  { art: SET_SQUARE, at: { left: "1.8%", top: "49%" }, size: 4.4, tilt: -9, time: 24 },
  { art: BOOK, at: { left: "1.2%", bottom: "12%" }, size: 5, tilt: 9, time: 18 },
];

/** Faint school drawings that drift slowly behind the start page. Decoration only. */
export default function EduBackdrop() {
  return (
    <div className="edu" aria-hidden="true">
      {ITEMS.map(({ art, at, size, tilt, time, warm }, i) => (
        <span
          key={i}
          data-warm={warm}
          style={{ ...at, "--size": `${size}em`, "--tilt": `${tilt}deg`, animationDuration: `${time}s`, animationDelay: `${-i * 3}s` } as CSSProperties}
        >
          {typeof art === "string" ? <i>{art}</i> : <svg viewBox="0 0 24 24">{art}</svg>}
        </span>
      ))}
    </div>
  );
}

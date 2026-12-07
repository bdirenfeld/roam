"use client";

/**
 * The trip as one picture, full screen, with a way to send it (6 Dec 2026).
 * Opened from "Picture" in the Settings Share row. What the picture says is
 * decided in src/lib/share/tripPicture.ts; this file only draws it and hands
 * it to the phone's share sheet together with the trip link.
 *
 * Drawn on a canvas, not built from HTML, because it has to leave as an image
 * file. No Roam mark on it: he turned down every version.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import { BOTTOM_PAD, HEAD_H, PICTURE_H, PICTURE_W, type PictureRow, type TripPictureModel } from "@/lib/share/tripPicture";

const SCALE = 3;
const FONT = `"DM Sans", system-ui, sans-serif`;
const INK = "#1b1b2f";
const PAD_X = 24;
const DATE_RIGHT = 80;
const SPINE_X = 96;
const NAME_X = 122;
const NAME_RIGHT = PICTURE_W - 18;

// Material icons, 24-unit boxes.
const PLANE = "M21 16v-2l-8-5V3.5C13 2.67 12.33 2 11.5 2S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z";
const TRAIN = "M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z";
const BED = "M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z";

const SIZES = {
  big: { name: 18.5, date: 13.5, sub: 12.5 },
  normal: { name: 16.5, date: 12.5, sub: 11.5 },
  tight: { name: 15.5, date: 12, sub: 10.5 },
} as const;

type Ctx = CanvasRenderingContext2D;

function icon(ctx: Ctx, path: string, x: number, y: number, size: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = fill;
  ctx.fill(new Path2D(path));
  ctx.restore();
}

function fit(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t.trimEnd() + "…").width > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** Break a title onto at most two lines. */
function wrapTwo(ctx: Ctx, text: string, max: number): string[] {
  if (ctx.measureText(text).width <= max) return [text];
  const words = text.split(" ");
  let first = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (ctx.measureText(next).width > max && first) break;
    first = next;
  }
  const rest = words.slice(i).join(" ");
  const clean = first.replace(/\s*[—–-]$/, "");
  return rest ? [clean, fit(ctx, rest, max)] : [fit(ctx, clean, max)];
}

function shadow(ctx: Ctx, on: boolean) {
  ctx.shadowColor = on ? "rgba(0,0,0,0.4)" : "transparent";
  ctx.shadowBlur = on ? 8 * SCALE : 0;
  ctx.shadowOffsetY = on ? 1 * SCALE : 0;
}

/** Letter-spaced capitals, a character at a time (canvas letterSpacing is not on every phone). */
function spaced(ctx: Ctx, text: string, x: number, y: number, gap: number) {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + gap;
  }
}

/** Where the words sit when a short trip leaves room: all at the bottom, name on top, or all on top. */
export type PictureAnchor = "bottom" | "split" | "top";

interface SubPiece { path: string | null; text: string }

/**
 * The lines under a day's name. The flight and the stay share a line when they
 * fit; a stay that does not fit takes its own line, and wraps (to three) before
 * it is ever cut: "the name of the hotel isn't cut off" (Brennan, 7 Dec 2026).
 */
function subLines(ctx: Ctx, row: PictureRow, subSize: number): SubPiece[][] {
  if (!row.flight && !row.stay) return [];
  ctx.font = `400 ${subSize}px ${FONT}`;
  const ic = subSize + 0.5 + 4;
  const avail = NAME_RIGHT - NAME_X;
  const w = (t: string) => ctx.measureText(t).width;
  const flight: SubPiece | null = row.flight ? { path: PLANE, text: row.flight } : null;
  if (!row.stay) return [[flight as SubPiece]];
  const flightW = flight ? ic + w(flight.text) + 12 : 0;
  if (flightW + ic + w(row.stay) <= avail) return [[...(flight ? [flight] : []), { path: BED, text: row.stay }]];

  const lines: SubPiece[][] = flight ? [[flight]] : [];
  const words = row.stay.split(" ");
  const wrapped: string[] = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ic + w(next) > avail) { wrapped.push(cur); cur = word; } else cur = next;
  }
  if (cur) wrapped.push(cur);
  const kept = wrapped.slice(0, 3);
  if (wrapped.length > 3) kept[2] = fit(ctx, wrapped.slice(2).join(" "), avail - ic);
  kept.forEach((text, i) => lines.push([{ path: i === 0 ? BED : null, text: fit(ctx, text, avail - ic) }]));
  return lines;
}

export function drawTripPicture(canvas: HTMLCanvasElement, model: TripPictureModel, cover: HTMLImageElement | null, anchor: PictureAnchor = "bottom") {
  const W = model.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const n = model.rows.length;
  const size = SIZES[model.density];
  const nameLH = size.name * 1.25;
  const subLH = size.sub * 1.35;

  // Measure first: a wrapped stay makes its row taller, and the rows above move up.
  const subs = model.rows.map((r) => subLines(ctx, r, size.sub));
  const contentH = (i: number) => (model.rows[i].name ? nameLH : 0) + subs[i].length * subLH;
  const headH = HEAD_H + (model.titleLines - 1) * 34;
  let base = model.rowH;
  const rowHs = () => model.rows.map((_, i) => Math.max(base, Math.ceil(contentH(i)) + 12));
  const total = () => rowHs().reduce((a, b) => a + b, 0);
  const room = PICTURE_H - BOTTOM_PAD - headH - 30;
  while (base > 40 && total() > room) base -= 1;
  const heights = rowHs();
  const listH = total();
  const H = Math.max(model.height, 30 + headH + listH + BOTTOM_PAD);

  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

  // Ground: the journey's own cover, filling the picture, then darkened.
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  if (cover && cover.naturalWidth) {
    const s = Math.max(W / cover.naturalWidth, H / cover.naturalHeight);
    const w = cover.naturalWidth * s;
    const h = cover.naturalHeight * s;
    ctx.drawImage(cover, (W - w) / 2, (H - h) / 2, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, anchor === "bottom" ? "rgba(14,16,24,0.30)" : "rgba(14,16,24,0.50)");
    g.addColorStop(0.35, "rgba(14,16,24,0.40)");
    g.addColorStop(1, "rgba(14,16,24,0.68)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Title block: rule, dates above it, name above those.
  const bottomTop = H - BOTTOM_PAD - listH;
  const TOP_Y = 66;
  const ruleY = anchor === "bottom" ? bottomTop - 22 : Math.min(bottomTop - 22, TOP_Y + headH - 22);
  const listTop = anchor === "top" ? ruleY + 22 : bottomTop;

  ctx.textBaseline = "alphabetic";
  shadow(ctx, false);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(PAD_X, ruleY, W - PAD_X * 2, 1.5);

  shadow(ctx, true);
  ctx.textAlign = "left";
  ctx.font = `500 10.5px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  const rangeY = ruleY - 14;
  spaced(ctx, model.range.toUpperCase(), PAD_X, rangeY, 10.5 * 0.18);

  // One line shrinks to fit; a name the model gave two lines is wrapped.
  let titleSize = model.title.length > 13 ? 30 : 40;
  ctx.font = `500 ${titleSize}px ${FONT}`;
  while (model.titleLines === 1 && titleSize > 20 && ctx.measureText(model.title).width > W - PAD_X * 2) {
    titleSize -= 1;
    ctx.font = `500 ${titleSize}px ${FONT}`;
  }
  ctx.fillStyle = "#fff";
  const lines = model.titleLines === 1 ? [fit(ctx, model.title, W - PAD_X * 2)] : wrapTwo(ctx, model.title, W - PAD_X * 2);
  const lineH = titleSize * 1.12;
  let ty = rangeY - 10.5 - 12;
  for (let i = lines.length - 1; i >= 0; i--) {
    ctx.fillText(lines[i], PAD_X, ty);
    ty -= lineH;
  }

  // Row centres, then the spine from the first day to the last.
  const centres: number[] = [];
  let top = listTop;
  heights.forEach((h) => { centres.push(top + h / 2); top += h; });
  shadow(ctx, false);
  if (n > 1) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(SPINE_X - 1, centres[0], 2, centres[n - 1] - centres[0]);
  }

  model.rows.forEach((row: PictureRow, i) => {
    const y = centres[i];

    // Marker.
    shadow(ctx, false);
    if (row.marker === "plane" || row.marker === "train") {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(SPINE_X, y, 12, 0, Math.PI * 2);
      ctx.fill();
      icon(ctx, row.marker === "plane" ? PLANE : TRAIN, SPINE_X - 7.5, y - 7.5, 15, INK);
    } else if (row.marker === "empty") {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(SPINE_X, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3b4250";
      ctx.beginPath();
      ctx.arc(SPINE_X, y, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.arc(SPINE_X, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(SPINE_X, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Date: weekday quiet, number strong, set against the spine.
    shadow(ctx, true);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.font = `600 ${size.date}px ${FONT}`;
    ctx.fillStyle = "#fff";
    const num = String(row.day);
    ctx.fillText(num, DATE_RIGHT, y);
    const numW = ctx.measureText(num).width;
    ctx.font = `400 ${size.date}px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.fillText(row.weekday, DATE_RIGHT - numW - 5, y);

    // Name, and under it the flight and the stay, centred on the row as one block.
    ctx.textAlign = "left";
    let lineY = y - contentH(i) / 2;
    if (row.name) {
      ctx.font = `500 ${size.name}px ${FONT}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(fit(ctx, row.name, NAME_RIGHT - NAME_X), NAME_X, lineY + nameLH / 2);
      lineY += nameLH;
    }
    const ic = size.sub + 0.5;
    for (const pieces of subs[i]) {
      const subY = lineY + subLH / 2;
      let x = NAME_X;
      ctx.font = `400 ${size.sub}px ${FONT}`;
      for (const p of pieces) {
        if (p.path) {
          shadow(ctx, false);
          icon(ctx, p.path, x, subY - ic / 2 - 0.5, ic, "rgba(255,255,255,0.8)");
          shadow(ctx, true);
        }
        x += ic + 4;
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fillText(p.text, x, subY);
        x += ctx.measureText(p.text).width + 12;
      }
      lineY += subLH;
    }
    ctx.textBaseline = "alphabetic";
  });
  shadow(ctx, false);
}

function loadCover(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    // A photo from another site must be asked for this way or the canvas
    // cannot leave as a file. Roam's own /api/trips/<id>/cover needs no asking.
    if (/^https?:/i.test(url)) img.crossOrigin = "anonymous";
    const done = (v: HTMLImageElement | null) => resolve(v);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    setTimeout(() => done(null), 12000);
    img.src = url;
  });
}

const fileName = (title: string) => `${title.replace(/[^A-Za-z0-9À-ÿ]+/g, " ").trim() || "Trip"}.jpg`;

interface Props {
  /** Null while the days are still loading. */
  model: TripPictureModel | null;
  coverUrl: string | null;
  /** The trip link, sent with the picture. */
  link: string | null;
  onClose: () => void;
  /** Mock only: try the words higher up on a short trip. */
  anchor?: PictureAnchor;
}

export default function TripPicture({ model, coverUrl, link, onClose, anchor = "bottom" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!model) return;
    let off = false;
    setFile(null);
    (async () => {
      const fonts = typeof document !== "undefined" ? document.fonts : null;
      const [cover] = await Promise.all([
        loadCover(coverUrl),
        fonts ? Promise.all([400, 500, 600].map((w) => fonts.load(`${w} 16px "DM Sans"`))).catch(() => null) : null,
      ]);
      const canvas = canvasRef.current;
      if (off || !canvas) return;
      drawTripPicture(canvas, model, cover, anchor);
      try {
        canvas.toBlob((blob) => {
          if (!off && blob) setFile(new File([blob], fileName(model.title), { type: "image/jpeg" }));
        }, "image/jpeg", 0.92);
      } catch {
        // A cover that slipped through without permission: draw it plain.
        drawTripPicture(canvas, model, null, anchor);
        canvas.toBlob((blob) => {
          if (!off && blob) setFile(new File([blob], fileName(model.title), { type: "image/jpeg" }));
        }, "image/jpeg", 0.92);
      }
    })();
    return () => { off = true; };
  }, [model, coverUrl, anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const send = useCallback(async () => {
    if (!file) return;
    const data: ShareData = { files: [file], ...(link ? { text: link } : {}) };
    if (typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share(data); } catch { /* closed the sheet */ }
      return;
    }
    // No share sheet (a desktop browser): save the picture, copy the link.
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    let copied = false;
    if (link) { try { await navigator.clipboard.writeText(link); copied = true; } catch { /* no clipboard */ } }
    setNote(copied ? "Picture saved. Link copied." : "Picture saved.");
  }, [file, link]);

  const btn = "absolute top-3 w-11 h-11 rounded-full flex items-center justify-center text-white";
  // On the body, not inside Settings: on the phone Settings is a sheet that
  // slides (a transform), and a "fixed" box inside it is pinned to the sheet,
  // not the screen. The picture opened pushed down with its last day cut off
  // (Brennan's Tuscany, 7 Dec 2026).
  return createPortal(
    <div {...NESTED_SHEET_ATTR}>
      <div className="fixed inset-0 z-[90] bg-black overflow-y-auto" role="dialog" aria-modal="true" aria-label="Picture of the trip" data-testid="trip-picture">
        <div className="min-h-full flex items-center justify-center">
          {model ? (
            <canvas
              ref={canvasRef}
              data-testid="trip-picture-canvas"
              style={{ width: "100%", maxWidth: `calc(100dvh * ${model.width} / ${model.height})`, height: "auto", display: "block" }}
            />
          ) : (
            <p className="text-[13px] text-white/60">Making the picture…</p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className={`${btn} left-3`} style={{ position: "fixed", background: "rgba(0,0,0,0.38)" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <button type="button" onClick={send} disabled={!file} aria-label="Send the picture" className={`${btn} right-3 disabled:opacity-40`} style={{ position: "fixed", background: "rgba(0,0,0,0.38)" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v9h14v-9h-1" /></svg>
        </button>
        {note && (
          <p className="fixed bottom-5 left-1/2 -translate-x-1/2 px-3.5 py-2 rounded-full text-[13px] text-white" style={{ background: "rgba(0,0,0,0.6)" }} role="status">{note}</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

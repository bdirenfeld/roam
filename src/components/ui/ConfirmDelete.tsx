"use client";

/**
 * The one delete confirmation (20 Dec 2026). Brennan: the old box was "too big
 * and cumbersome and clunky for our app": a full-width sheet, a 22px title and
 * two full-width buttons. It was copied in three places (journey card, past
 * journeys, journey settings); every delete now uses this, so it stays small.
 * Phone: a small card floating above the bottom edge. Computer: a small card in
 * the middle. Tap outside or Cancel closes it.
 */
import { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";

export default function ConfirmDelete({
  title,
  onConfirm,
  onCancel,
  busy = false,
  layer = 60,
  nested = false,
}: {
  title: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  /** z-index: 60 over pages, 90 over another sheet (journey settings). */
  layer?: 60 | 90;
  /** Inside another sheet (journey settings): keep that sheet open behind it. */
  nested?: boolean;
}) {
  const z = layer === 90 ? "z-[90]" : "z-[60]";
  return (
    <div {...(nested ? NESTED_SHEET_ATTR : {})} data-confirm-delete>
      <div className={`fixed inset-0 bg-black/30 ${z}`} onClick={() => !busy && onCancel()} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`Delete ${title}?`}
        className={`fixed left-3 right-3 ${z} mx-auto max-w-[340px] rounded-2xl bg-white p-4 text-center shadow-xl md:left-1/2 md:right-auto md:top-1/2 md:w-[340px] md:-translate-x-1/2 md:-translate-y-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] md:bottom-auto`}
      >
        <p className="text-[16px] font-semibold leading-snug text-gray-900">Delete &ldquo;{title}&rdquo;?</p>
        <p className="mt-1 text-[13px] text-gray-500">This can’t be undone.</p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 flex-1 rounded-full border border-black/10 bg-white text-[14px] font-medium text-gray-600 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="h-10 flex-1 rounded-full bg-red-600 text-[14px] font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

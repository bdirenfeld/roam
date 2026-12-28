/**
 * A phone bottom sheet that opens as a centred window on a computer (27 Dec 2026, Brennan,
 * mock approved): Bookings and Guides were narrow sheets stuck to the bottom edge while Budget,
 * Settings and Help opened centred. Add these to the sheet's own classes; the phone is untouched.
 */
/** On the `fixed inset-0 flex items-end` wrapper. */
export const SHEET_WRAP_DESK = "md:items-center md:justify-center md:p-6";
/** On the white panel: Budget's width, round on every corner, never taller than the window. */
export const SHEET_PANEL_DESK = "md:max-w-[620px] md:rounded-2xl md:max-h-[86vh] md:shadow-[0_12px_44px_rgba(26,26,46,0.20)]";
/** On the drag handle: a mouse has nothing to drag. */
export const SHEET_HANDLE_DESK = "md:hidden";
/** The panel of a window that opens on top of another window (Copy over Settings): narrower, so it reads as a box on it. */
export const SHEET_PANEL_DESK_NARROW = "md:max-w-[460px] md:rounded-2xl md:max-h-[86vh] md:shadow-[0_12px_44px_rgba(26,26,46,0.20)]";

'use client';
import { CaretLeft, CaretRight, Check, X } from '@phosphor-icons/react';
import Overlay from '@/components/ui/Overlay';
import { BOXED_ROWS } from '@/components/ui/boxedRows';
import { GROUPS, LIST_ORDER, TOURS, listMark, type TourId, type TourRecord } from '@/lib/onboarding/walkthroughs';

/** One line each in rounded boxes, the same as Bookings and Budget (23 Dec 2026). */
export default function WalkthroughLibrary({ tours, firstJourney, firstStep, computer, onFirstJourney, onPick, onResetAll, onClose, onBack }: {
  tours: TourRecord;
  firstJourney: 'new' | 'underway' | 'done';
  firstStep: string;
  computer: boolean;
  onFirstJourney: () => void;
  onPick: (id: TourId) => void;
  onResetAll: () => void;
  onClose: () => void;
  /** The list opens from Help, so it carries the way back to it (his finding, 24 Nov 2026). */
  onBack?: () => void;
}) {
  const ids = LIST_ORDER.filter(id => !TOURS[id].device || TOURS[id].device === (computer ? 'computer' : 'phone'));
  const row = (key: string, title: string, benefit: string, mark: string | null, onClick: () => void) => (
    <button key={key} type="button" onClick={onClick} title={benefit}
      className="flex min-h-[45px] w-full items-center gap-3 px-[15px] text-left text-[15px] font-medium transition-colors hover:bg-activity/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-activity">
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {mark === 'done' ? <span role="img" aria-label="Done" className="flex-none"><Check size={13} weight="bold" color="#1D7A55" aria-hidden="true" /></span>
        : mark ? <span className="flex-none text-[13px] font-normal text-activity/65" aria-label={`In progress: ${mark}`}>{mark}</span> : null}
      <CaretRight size={12} weight="bold" className="flex-none text-activity/55" aria-hidden="true" />
    </button>
  );
  const section = (label: string, rows: React.ReactNode) => (
    <section key={label} aria-label={label} className="mb-3.5">
      <h3 className="mb-1.5 px-2 text-[13px] font-medium text-activity/65">{label}</h3>
      <div className={`${BOXED_ROWS} overflow-hidden`}>{rows}</div>
    </section>
  );
  return (
    <Overlay label="Walkthroughs" onClose={onClose} widthClassName="md:w-[420px]">
      <div className="flex flex-shrink-0 items-center px-5 pt-3 pb-2.5 text-activity">
        {onBack && (
          <button type="button" aria-label="Back to Help" onClick={onBack} className="relative -ml-1 mr-2 grid h-7 w-5 flex-none place-items-center">
            <span aria-hidden="true" className="absolute -inset-y-2 -inset-x-3" /><CaretLeft size={16} weight="bold" />
          </button>
        )}
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">Walkthroughs</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="relative grid h-7 w-7 flex-none place-items-center rounded-full bg-gray-100 transition-colors hover:bg-gray-200">
          <span aria-hidden="true" className="absolute -inset-2" /><X size={13} weight="bold" color="#6B7280" />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-6 text-activity" data-testid="walkthrough-library">
        {section('Start here', row('first', 'Your first journey', 'Search, save a place, and put it on a day.', firstJourney === 'done' ? 'done' : firstJourney === 'underway' ? firstStep : null, onFirstJourney))}
        {GROUPS.map(g => {
          const here = ids.filter(id => TOURS[id].group === g);
          return here.length > 0 && section(g, here.map(id => row(id, id === 'card' ? 'Place details' : id === 'notes' ? 'Notes & checklists' : TOURS[id].title, TOURS[id].benefit, listMark(id, tours[id]), () => onPick(id))));
        })}
        <div className="text-center">
          <button type="button" onClick={onResetAll} className="min-h-11 px-4 text-[14px] text-activity/65 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-activity">Show all again</button>
        </div>
      </div>
    </Overlay>
  );
}

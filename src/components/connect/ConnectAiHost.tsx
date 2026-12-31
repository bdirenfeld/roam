"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { AI_LINK, AI_LINK_FULL, NOT_WORKING, PICK_AI, WHERE_TO_ADD, aiWord, stepFor } from "@/lib/connect/ai";
import { HERO_PHOTOS } from "@/lib/landing/heroPhotos";
import { FUNNEL, funnelEvent } from "@/lib/funnel";
import { openHelp } from "@/lib/help/unread";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useToast } from "@/components/ui/Toast";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { closeAsk, closeConnect, openConnect, refreshAi, sinceAsked, startAi, useAi } from "./aiStore";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
/** While the box waits for an AI, ask this often. */
const WAIT_MS = 3000;
/** Coming back to Roam asks again, but not more often than this. */
const BACK_MS = 10000;

/**
 * Mounted once for the whole app (app layout). It asks the server whether an AI is connected,
 * keeps asking while the box is open and waiting, and draws the box itself.
 */
export default function ConnectAiHost() {
  const ai = useAi();
  const waiting = ai.open && !ai.status?.connected;

  useEffect(() => { startAi(); }, []);

  // They leave Roam to add the link in their AI. Coming back, look again.
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible" && sinceAsked() > BACK_MS) void refreshAi(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, []);

  useEffect(() => {
    if (!waiting) return;
    void refreshAi();
    const t = setInterval(() => { void refreshAi(); }, WAIT_MS);
    return () => clearInterval(t);
  }, [waiting]);

  if (ai.ask && !ai.open) return createPortal(<Ask photo={ai.photo} />, document.body);
  if (!ai.open) return null;
  return createPortal(<Box connected={!!ai.status?.connected} name={ai.status?.name ?? null} photo={ai.photo} />, document.body);
}

/** The small window at sign-in (31 Dec 2026): one ask, one button, and a way to say not now. */
function Ask({ photo }: { photo: number }) {
  useEscapeKey(closeAsk);
  const pic = HERO_PHOTOS[photo];
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-6" style={{ background: "rgba(12,12,20,0.5)" }} onClick={closeAsk} data-testid="ai-ask-dim">
      <div role="dialog" aria-modal="true" aria-label="Plan your trips with your AI" data-testid="ai-ask" onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[320px] bg-white rounded-[20px] overflow-hidden" style={{ boxShadow: "0 18px 50px rgba(12,12,20,0.35)" }}>
        <div className="relative h-[104px] bg-[#2C3E57]">
          {pic && <Image src={pic.src} alt="" fill sizes="320px" className="object-cover" style={{ objectPosition: "center 40%" }} />}
          <button type="button" onClick={closeAsk} aria-label="Close" className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center text-white"><span className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "rgba(12,12,20,0.45)" }}><Cross /></span></button>
        </div>
        <div className="px-5 pt-4 pb-3 text-center">
          <h2 className="text-[18px] font-semibold leading-snug" style={{ color: INK }}>Plan your trips with your AI</h2>
          <p className="mt-1 text-[14px] leading-snug" style={{ color: CAPTION }}>Works with Claude, ChatGPT, Muse and others.</p>
          <button type="button" onClick={openConnect} data-testid="ai-ask-go" className="mt-4 w-full h-12 rounded-full text-white text-[15px] font-semibold active:opacity-80" style={{ background: INK }}>Connect your AI</button>
          <button type="button" onClick={closeAsk} data-testid="ai-ask-no" className="mt-1 w-full min-h-[44px] text-[14px]" style={{ color: CAPTION }}>Not now</button>
        </div>
      </div>
    </div>
  );
}

function Row({ lead, title, sub, end }: { lead?: React.ReactNode; title: string; sub?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-3 min-h-[56px]">
      {lead}
      <div className="flex-1 min-w-0">
        <p className="text-[14.5px] font-semibold leading-snug" style={{ color: INK }}>{title}</p>
        {sub && <p className="text-[13px] leading-snug mt-0.5" style={{ color: CAPTION }}>{sub}</p>}
      </div>
      {end}
    </div>
  );
}

const Num = ({ children, green }: { children: React.ReactNode; green?: boolean }) => (
  <span aria-hidden="true" className="w-[26px] h-[26px] rounded-full flex items-center justify-center flex-shrink-0 text-[13px] font-semibold" style={green ? { background: "#1D7A55", color: "#fff" } : { background: "#F0EFEB", color: INK }}>{children}</span>
);

const Cross = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
);

function Box({ connected, name, photo }: { connected: boolean; name: string | null; photo: number }) {
  const [help, setHelp] = useState(false);
  // Which AI they said they use; the steps are written for it. Asked first, every time the box opens.
  const [which, setWhich] = useState<string | null>(null);
  const step = stepFor(which);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const who = aiWord(name);
  useEscapeKey(closeConnect);

  const view: "pick" | "steps" | "help" | "done" = connected ? "done" : help ? "help" : which === null ? "pick" : "steps";
  const title = view === "done" ? `Connected to ${who}` : view === "help" ? "Need help?" : view === "steps" ? `Connect ${step.who}` : "Connect your AI";
  const pic = HERO_PHOTOS[photo];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(AI_LINK_FULL);
      funnelEvent(FUNNEL.aiCopied);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ message: "Couldn't copy. Press and hold the link to copy it." });
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(12,12,20,0.5)" }} onClick={closeConnect} data-testid="ai-dim">
      <div role="dialog" aria-modal="true" aria-label={title} data-testid="ai-box" data-view={view} onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[398px] max-h-full bg-white rounded-[20px] overflow-hidden flex flex-col" style={{ boxShadow: "0 18px 50px rgba(12,12,20,0.35)" }}>
        {view === "steps" || view === "pick" ? (
          // The same photo as the card that opened it, so the box reads as that card's next step.
          <div className="relative h-20 flex-shrink-0 bg-[#2C3E57] text-white">
            {pic && <Image src={pic.src} alt="" fill sizes="398px" className="object-cover" style={{ objectPosition: "center 40%" }} />}
            <span aria-hidden="true" className="absolute inset-0" style={{ background: "linear-gradient(to top, rgba(12,12,20,0.82) 0%, rgba(12,12,20,0.35) 100%)" }} />
            <h2 className="absolute left-[18px] bottom-3 text-[19px] font-medium">{title}</h2>
            <button type="button" onClick={closeConnect} aria-label="Close" className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center"><Cross /></button>
          </div>
        ) : (
          <div className="flex items-center justify-between pl-[18px] pr-2 pt-2 flex-shrink-0">
            <div className="flex items-center gap-1 min-w-0">
              {view === "help" && (
                <button type="button" onClick={() => setHelp(false)} aria-label="Back" className="-ml-3 w-11 h-11 flex items-center justify-center text-[22px] leading-none" style={{ color: INK }}>‹</button>
              )}
              <h2 className="text-[17px] font-semibold truncate" style={{ color: INK }}>{title}</h2>
            </div>
            <button type="button" onClick={closeConnect} aria-label="Close" className="w-11 h-11 flex items-center justify-center flex-shrink-0" style={{ color: INK }}>
              <span className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#F0EFEB" }}><Cross /></span>
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4">
          {view === "pick" && (
            <>
              <p className="text-[16px] font-medium mb-3 px-1" style={{ color: INK }}>Which AI do you use?</p>
              <div className={BOXED_ROWS}>
                {PICK_AI.map((name) => (
                  <button key={name} type="button" onClick={() => setWhich(name)} data-testid={`ai-pick-${name}`} className="w-full flex items-center justify-between min-h-[50px] px-4 text-left text-[15px] active:opacity-70" style={{ color: INK }}>
                    <span>{name}</span>
                    <span aria-hidden="true" className="text-[18px]" style={{ color: "rgba(26,26,46,0.4)" }}>›</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {view === "steps" && (
            <>
              <div className={BOXED_ROWS}>
                <Row lead={<Num>1</Num>} title="Copy Roam&rsquo;s link" sub={<span className="select-all whitespace-nowrap text-[12.5px]">{AI_LINK}</span>} end={
                  <button type="button" onClick={copy} aria-label="Copy Roam&rsquo;s link" data-testid="ai-copy" className="flex-shrink-0 h-9 min-w-[64px] px-3 rounded-full text-[13.5px] font-semibold active:opacity-70" style={{ color: INK, boxShadow: "inset 0 0 0 1.5px rgba(26,26,46,0.25)" }}>{copied ? "Copied" : "Copy"}</button>
                } />
                <Row lead={<Num>2</Num>} title={`Add it to ${step.who} as a connector`} sub={step.where} />
                <Row lead={<Num>3</Num>} title="Sign in to Roam, then Allow" />
                <div role="status"><Row lead={<span className="w-[26px] flex justify-center flex-shrink-0"><span className="ai-wait" aria-hidden="true" /></span>} title="Waiting for your AI&hellip;" /></div>
              </div>
              <div className="mt-2 flex items-center justify-center gap-4">
                <button type="button" onClick={() => setWhich(null)} data-testid="ai-change" className="min-h-[44px] px-3 text-[14px] underline underline-offset-4" style={{ color: CAPTION }}>Change AI</button>
                <button type="button" onClick={() => setHelp(true)} data-testid="ai-help" className="min-h-[44px] px-3 text-[14px] underline underline-offset-4" style={{ color: CAPTION }}>Need help?</button>
              </div>
            </>
          )}

          {view === "help" && (
            <>
              <p className="text-[13px] font-semibold mb-2 px-1" style={{ color: INK }}>Where to add it</p>
              <div className={BOXED_ROWS}>{WHERE_TO_ADD.map(([a, b]) => <Row key={a} title={a} sub={b} />)}</div>
              <p className="text-[13px] font-semibold mt-5 mb-2 px-1" style={{ color: INK }}>Not working?</p>
              <div className={BOXED_ROWS}>{NOT_WORKING.map(([a, b]) => <Row key={a} title={a} sub={b} />)}</div>
              <button type="button" onClick={() => { closeConnect(); openHelp(); }} className="mt-3 w-full min-h-[48px] rounded-full flex items-center justify-center gap-2 text-[15px] font-medium active:opacity-70" style={{ color: INK, boxShadow: "inset 0 0 0 1.5px rgba(26,26,46,0.25)" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H10l-4.5 4V16H4z" /></svg>
                Ask a question
              </button>
            </>
          )}

          {view === "done" && (
            <>
              <div className={BOXED_ROWS}>
                <Row lead={<Num green><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></Num>} title={`Tell ${who} to use Roam`} sub={`Anything you\u2019d do in Roam, just ask ${who} to do it for you.`} />
              </div>
              <button type="button" onClick={closeConnect} data-testid="ai-done" className="mt-4 w-full h-12 rounded-full text-white text-[15px] font-semibold active:opacity-80" style={{ background: INK }}>Done</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

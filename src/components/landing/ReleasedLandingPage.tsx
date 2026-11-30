'use client';
import { useEffect, useRef, useState } from 'react';
import { Playfair_Display } from 'next/font/google';
import JourneySignIn from './JourneySignIn';
import { FUNNEL, funnelEvent, funnelSource } from '@/lib/funnel';
import { PARIS_DEMO_KEY } from '@/app/demo/storageKey';
import './connectorLanding.css';
import './roamLanding.css';

// The front page (30 Nov 2026). Four shapes, each passing Brennan's blur test: the hero shows the
// product working (a prompt goes in, the trip builds, the group opens it), then the clickable
// Paris demo, then how your AI connects, then pricing. Copy follows Muse: lead with the trip,
// the AI second. Photos only from his own trips, never a face.
// Playfair is loaded here only: the app itself dropped it for DM Sans (24 Sep 2026).
const serif = Playfair_Display({ subsets: ['latin'], weight: ['500'], style: ['normal', 'italic'], variable: '--rl-serif', display: 'swap' });

const CONNECTOR_URL = 'https://roam-roan.vercel.app/api/mcp';

// The hero loop: what the visitor sees Roam do, in the app's own look, on the Paris example.
const PROMPT = 'Plan 8 days in Paris and Normandy for the four of us. Book the big sights.';
const ROWS = [
  { day: 'Thu', time: '7:30 PM', title: 'Fly to Paris', sub: 'Leave home 3:55 PM · 4 boarding passes', tag: 'Booked' },
  { day: 'Fri', time: '10:00 AM', title: 'Leave for the hotel', sub: 'RER B · 1 h 05', tag: '' },
  { day: 'Sat', time: '9:30 AM', title: 'Eiffel Tower', sub: 'Timed entry for 4', tag: 'Booked' },
  { day: 'Sun', time: '10:00 AM', title: 'Palace of Versailles', sub: 'Train from Invalides · 30 min', tag: 'Booked' },
];
// Step 0 types the prompt; 1 opens the trip; 2–5 add each day; 6 the deadline; 7 the group opens it.
const LAST = 7;

function HeroLoop() {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    // Still for anyone who asks the system for less motion: the finished trip.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setTyped(PROMPT.length); setStep(LAST); return; }
    let t: ReturnType<typeof setTimeout>;
    let s = 0, c = 0;
    const tick = () => {
      if (s === 0 && c < PROMPT.length) { c += 2; setTyped(Math.min(c, PROMPT.length)); t = setTimeout(tick, 45); return; }
      if (s < LAST) { s += 1; setStep(s); t = setTimeout(tick, s === 1 ? 700 : 650); return; }
      t = setTimeout(() => { s = 0; c = 0; setStep(0); setTyped(0); t = setTimeout(tick, 600); }, 3200);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, []);
  return <div className="rl-loop" aria-label="Roam building a trip from a request to your AI">
    <div className="rl-loop-ask"><span className="rl-loop-who"><i />Your AI</span><p>{PROMPT.slice(0, typed)}<b className={typed < PROMPT.length ? 'rl-caret' : 'rl-caret rl-caret-off'} /></p></div>
    <div className={`rl-loop-trip ${step >= 1 ? 'on' : ''}`}>
      <div className="rl-loop-hd"><span className="rl-slice-mark">Roam</span><span>Paris and Normandy · 4 travellers</span></div>
      <ul>
        {ROWS.map((r, i) => <li key={r.title} className={step >= i + 2 ? 'on' : ''}>
          <em>{r.day}</em><b>{r.time}</b><span>{r.title}<small>{r.sub}</small></span>{r.tag && <i className="rl-ok">{r.tag}</i>}
        </li>)}
      </ul>
      <div className={`rl-loop-deadline ${step >= 6 ? 'on' : ''}`}><b>Book by Friday</b> · L&apos;Angle Saint-Laurent opens bookings</div>
      <div className={`rl-loop-group ${step >= 7 ? 'on' : ''}`}><span className="rl-faces"><i>S</i><i>M</i><i>L</i></span>Sam, Maya and Leo opened the trip</div>
    </div>
  </div>;
}

/** openSignIn: arrived from a page that needs sign-in (a trip link, the connector's approval), which comes back after it. */
export default function ReleasedLandingPage({ signInFailed = false, openSignIn = false }: { signInFailed?: boolean; openSignIn?: boolean }) {
  const auth = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'week' | 'day'>('week');
  const [run, setRun] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const connector = useRef<HTMLInputElement>(null);
  useEffect(() => {
    funnelSource(window.location.search);
    funnelEvent(FUNNEL.landingView);
    if (window.innerWidth < 760) setView('day');
    if (signInFailed || openSignIn) auth.current?.showModal();
    // "Plan a journey" inside the sample asks for sign-in here (demo/DemoClient).
    const onMessage = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === 'roam-demo-signin') auth.current?.showModal(); };
    // The bar stays at the top all the way down, solid once the top of the hero has scrolled
    // under it. Watched, not measured: the page may scroll a container rather than the window.
    const top = document.getElementById('top-edge');
    const io = top && typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting)) : null;
    if (top && io) io.observe(top);
    window.addEventListener('message', onMessage);
    return () => { window.removeEventListener('message', onMessage); io?.disconnect(); };
  }, [signInFailed, openSignIn]);
  const signIn = () => auth.current?.showModal();
  const pick = (v: 'week' | 'day') => { setView(v); funnelEvent(FUNNEL.landingDemo); };
  // Start over: forget this tab's changes to the sample and load it fresh.
  const startOver = () => { try { sessionStorage.removeItem(PARIS_DEMO_KEY); } catch { /* nothing kept */ } setRun((n) => n + 1); };
  async function copyConnector() {
    try {
      await navigator.clipboard.writeText(CONNECTOR_URL);
      setCopyStatus('Copied.');
    } catch {
      connector.current?.focus();
      connector.current?.select();
      setCopyStatus('Select the link and copy it.');
    }
  }
  return <div className={`connector-landing rl ${serif.variable}`}>
    <nav className={`rl-nav ${scrolled ? 'rl-nav-solid' : ''}`} aria-label="Main navigation"><div className="rl-wrap">
      <a href="#top" className="rl-mark" aria-label="Roam, back to the top">Roam</a>
      <div className="rl-links">
        <a href="#journey">See it work</a><a href="#connect">Connect your AI</a><a href="#pricing">Pricing</a>
        <button className="rl-signin" onClick={signIn}>Sign in</button>
        <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey</button>
      </div>
    </div></nav>

    <header className="rl-hero" id="top">
      <span id="top-edge" className="rl-top-edge" aria-hidden />
      <div className="rl-hero-img" role="img" aria-label="Sunrise above the clouds, Haleakalā, Maui" />
      <div className="rl-wrap rl-hero-grid">
        <div className="rl-hero-copy">
          <h1>Your AI plans the trip.<br />Roam <em>runs it.</em></h1>
          <p className="rl-lead">The place your group trip lives: stays, travel, bookings and deadlines on one map. Your AI builds it. Your group just opens it.</p>
          <div className="rl-ctas">
            <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button>
            <a className="rl-btn rl-ghost" href="#journey">Try the example</a>
          </div>
        </div>
        <HeroLoop />
      </div>
    </header>

    <main>
      <section className="rl-section rl-planner" id="journey"><div className="rl-wrap">
        <div className="rl-demo-head">
          <div>
            <h2>Click around a <em>real trip.</em></h2>
            <p className="rl-sub">Eight days in Paris and Normandy, for a family of four.</p>
          </div>
          <div className="rl-demo-controls">
            <div className="rl-switch" role="group" aria-label="Sample journey view" data-view={view}>
              <button aria-pressed={view === 'week'} onClick={() => pick('week')}>Desktop</button>
              <button aria-pressed={view === 'day'} onClick={() => pick('day')}>Mobile</button>
              <span className="rl-switch-knob" aria-hidden />
            </div>
            <button className="rl-refresh" onClick={startOver} aria-label="Start over" title="Start over">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
            </button>
          </div>
        </div>
        <div className={`rl-stage ${view === 'day' ? 'rl-phone' : ''}`}><div className="rl-browser">
          <div className="rl-bar"><i /><i /><i /><span>Paris and Normandy · 8 days</span></div>
          <iframe key={`${view}-${run}`} src={`/demo?view=${view}`} title="Interactive Roam sample journey" loading="lazy" />
        </div></div>
        <div className="rl-demo-foot"><span>Nothing you change is saved.</span><a href={`/demo?view=${view}`} target="_blank" rel="noreferrer" onClick={() => funnelEvent(FUNNEL.landingDemo)}>Open sample journey</a></div>
      </div></section>

      <section className="rl-section rl-ai" id="connect"><div className="rl-wrap rl-ai-grid">
        <div>
          <p className="rl-eyebrow">Works with your AI</p>
          <h2>Already planning in <em>ChatGPT or Claude?</em></h2>
          <p className="rl-sub">Connect Roam once. Your AI builds the trip right in Roam, on a map your whole group can open. No copy-pasting, no spreadsheets.</p>
          <ol className="rl-steps-line">
            <li><span>1</span>Add Roam to your AI</li>
            <li><span>2</span>Ask it for the trip</li>
            <li><span>3</span>Your group opens it, free</li>
          </ol>
          <div className="rl-conn">
            <label className="rl-conn-label" htmlFor="connector-url">Connector link</label>
            <input ref={connector} id="connector-url" className="rl-conn-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} />
            <button className="rl-btn rl-gold rl-conn-copy" onClick={copyConnector}>Copy link</button>
            <p className="rl-copy-status" role="status">{copyStatus || 'Add it to your AI as a custom connector, sign in to Roam, then ask for the trip.'}</p>
          </div>
        </div>
        <div className="rl-flow">
          <div className="rl-bubble"><div className="rl-who"><i />Your AI</div><p>Plan 10 days in Tuscany and Rome for the six of us. My parents can&apos;t do long drives.</p></div>
          <span className="rl-arrow">↓</span>
          {/* What comes out is the trip itself (Muse, 30 Nov 2026): day rows, a deadline, the map. */}
          <div className="rl-slice" aria-label="The trip in Roam">
            <div className="rl-slice-hd"><span className="rl-slice-mark">Roam</span><span>Tuscany &amp; Rome · 6 travellers</span></div>
            <svg className="rl-slice-map" viewBox="0 0 400 110" role="img" aria-label="Map: Lucca, Florence, Rome">
              <rect width="400" height="110" fill="#EDEBE6" />
              <path d="M0 78 C60 70 90 92 150 80 S260 40 400 52" stroke="#DAD6CE" strokeWidth="10" fill="none" />
              <path d="M70 34 L170 50 L320 82" stroke="#4A6F9E" strokeWidth="2.5" strokeDasharray="5 5" fill="none" />
              <circle cx="70" cy="34" r="9" fill="#1A1A2E" /><text x="70" y="38" textAnchor="middle" fontSize="10" fill="#fff" fontWeight="700">1</text>
              <circle cx="170" cy="50" r="9" fill="#1A1A2E" /><text x="170" y="54" textAnchor="middle" fontSize="10" fill="#fff" fontWeight="700">2</text>
              <circle cx="320" cy="82" r="9" fill="#B0541F" /><text x="320" y="86" textAnchor="middle" fontSize="10" fill="#fff" fontWeight="700">3</text>
              <text x="84" y="28" fontSize="11" fill="#3A3A4E">Lucca</text><text x="184" y="46" fontSize="11" fill="#3A3A4E">Florence</text><text x="334" y="80" fontSize="11" fill="#3A3A4E">Rome</text>
            </svg>
            <div className="rl-slice-day">Tue · Florence</div>
            <ul className="rl-slice-rows">
              <li><b>9:10</b><span>Leave the villa for Florence<small>Train · 1 h 05 · no long drive</small></span></li>
              <li><b>11:00</b><span>Uffizi Gallery<small>Timed entry for 6</small></span><i className="rl-ok">Booked</i></li>
              <li><b>13:00</b><span>Lunch at Mercato Centrale<small>Two minutes from the station</small></span></li>
            </ul>
            <div className="rl-slice-deadline"><b>Book by Friday</b> · Vatican Museums tickets open for your Rome day</div>
          </div>
        </div>
      </div></section>

      <section className="rl-section rl-pricing" id="pricing"><div className="rl-wrap">
        <div className="rl-pricing-head">
          <h2>Simple pricing. <em>Guests are free.</em></h2>
          <p className="rl-sub">The organizer pays. Everyone on the trip opens it free, no account needed.</p>
        </div>
        <div className="rl-plans">
          <article className="rl-plan">
            <h3>One trip</h3>
            <p className="rl-amt">$29.95</p>
            <p className="rl-per">per trip</p>
            <ul><li>One journey, start to finish</li><li>Your whole group, free</li><li>Works with your AI</li></ul>
            <button className="rl-btn rl-line" onClick={signIn}>Plan a trip</button>
          </article>
          <article className="rl-plan rl-plan-best">
            <span className="rl-plan-tag">Best value</span>
            <h3>A year of Roam</h3>
            <p className="rl-amt">$70</p>
            <p className="rl-per">per year</p>
            <ul><li>Every trip you organize</li><li>Your whole group, free</li><li>Works with your AI</li></ul>
            <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button>
          </article>
        </div>
      </div></section>
    </main>
    <footer className="rl-footer"><div className="rl-wrap"><a href="#top" className="rl-mark">Roam</a><div><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></div></footer>
    <dialog ref={auth} className="roam-auth" aria-labelledby="auth-title" onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) auth.current?.close(); } }}>
      <button className="roam-auth-close" aria-label="Close sign-in" onClick={() => auth.current?.close()}>Close</button>
      {signInFailed && <p role="alert" className="px-8 pt-4 text-sm">Sign-in didn’t finish. Please try again.</p>}
      <JourneySignIn />
    </dialog>
  </div>;
}

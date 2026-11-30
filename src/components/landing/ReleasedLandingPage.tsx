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

// The hero loop (30 Nov 2026): the story Brennan asked for, in the app's own look, on the Paris
// example. A request goes to your AI, the week builds in the planner, it narrows to the day on a
// phone, then the group chat: "What's the plan?" is answered with the Roam link, and they open it.
const PROMPT = 'Plan 8 days in Paris and Normandy for the four of us. Book the big sights.';
const WEEK = [
  { day: 'Thu', blocks: [{ top: 70, h: 14, t: 'Fly to Paris', c: 'grey' }] },
  { day: 'Fri', blocks: [{ top: 16, h: 9, t: 'Train to hotel', c: 'leg' }, { top: 44, h: 12, t: 'Luxembourg', c: 'teal' }, { top: 62, h: 9, t: 'Breizh Café', c: 'food' }] },
  { day: 'Sat', blocks: [{ top: 12, h: 18, t: 'Eiffel Tower ✓', c: 'teal' }, { top: 36, h: 14, t: 'Champ de Mars', c: 'teal' }, { top: 62, h: 9, t: 'Chartier', c: 'food' }] },
  { day: 'Sun', blocks: [{ top: 8, h: 8, t: 'Train · 30 min', c: 'leg' }, { top: 18, h: 18, t: 'Versailles ✓', c: 'teal' }, { top: 40, h: 9, t: 'La Petite Venise', c: 'food' }] },
];
const DAY = [
  { time: '9:30 AM', title: 'Eiffel Tower', sub: 'Timed entry for 4 · light jackets', tag: 'Booked' },
  { time: '12:30 PM', title: 'Champ de Mars', sub: 'Picnic under the tower' },
  { time: '2:30 PM', title: 'Bateaux Parisiens', sub: 'An hour on the Seine' },
  { time: '6:00 PM', title: 'Bouillon Chartier', sub: 'Classic, loud and quick' },
];
const BLOCKS = WEEK.reduce((n, d) => n + d.blocks.length, 0);
// Scenes: 0 typing, 1 the week builds, 2 the day on a phone, 3 the group chat.
type Scene = { scene: 0 | 1 | 2 | 3; n: number };

function HeroLoop() {
  const [s, setS] = useState<Scene>({ scene: 0, n: 0 });
  const [typed, setTyped] = useState(0);
  // It plays once and stops on the group chat, with a Replay button (Brennan, 30 Nov 2026).
  const [play, setPlay] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDone(false); setTyped(0); setS({ scene: 0, n: 0 });
    // Still for anyone who asks for less motion: the finished week.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setTyped(PROMPT.length); setS({ scene: 1, n: BLOCKS }); return; }
    let t: ReturnType<typeof setTimeout>;
    const run = (scene: Scene['scene'], n: number) => { setS({ scene, n }); };
    const plan: [number, () => void][] = [];
    // Build the timeline once: [delay before, action].
    for (let c = 2; c <= PROMPT.length + 1; c += 2) plan.push([40, () => setTyped(Math.min(c, PROMPT.length))]);
    plan.push([500, () => run(1, 0)]);
    for (let i = 1; i <= BLOCKS; i++) plan.push([230, () => run(1, i)]);
    plan.push([1600, () => run(2, 0)]);
    for (let i = 1; i <= DAY.length; i++) plan.push([380, () => run(2, i)]);
    // Tap the Eiffel Tower: its card shows when to leave and the booking (the day, run for you).
    plan.push([900, () => run(2, DAY.length + 1)]);
    plan.push([2600, () => run(3, 0)]);
    for (let i = 1; i <= 4; i++) plan.push([900, () => run(3, i)]);
    let k = 0;
    const step = () => { const [, act] = plan[k]; act(); k += 1; if (k < plan.length) t = setTimeout(step, plan[k][0]); else setDone(true); };
    t = setTimeout(step, 600);
    return () => clearTimeout(t);
  }, [play]);
  let shown = 0;
  return <div className="rl-loop" aria-label="Roam: your AI builds the week, the day is on your phone, and your group opens the link">
    <div className={`rl-scene rl-scene-plan ${s.scene <= 1 ? 'on' : ''}`}>
      <div className="rl-loop-ask"><span className="rl-loop-who"><i />Your AI</span><p>{PROMPT.slice(0, typed)}<b className={s.scene === 0 ? 'rl-caret' : 'rl-caret rl-caret-off'} /></p></div>
      <div className={`rl-week ${s.scene === 1 ? 'on' : ''}`}>
        <div className="rl-loop-hd"><span className="rl-slice-mark">Roam</span><span>Paris and Normandy · Jun 3 – 10</span></div>
        <div className="rl-week-grid">
          {WEEK.map((d) => <div key={d.day} className="rl-week-col"><span className="rl-week-day">{d.day}</span>
            {d.blocks.map((b) => { shown += 1; const on = s.scene === 1 && s.n >= shown; return <i key={b.t} className={`rl-blk rl-blk-${b.c} ${on ? 'on' : ''}`} style={{ top: `${b.top + 12}%`, height: `${b.h}%` }}>{b.t}</i>; })}
          </div>)}
        </div>
      </div>
    </div>
    <div className={`rl-scene rl-scene-day ${s.scene === 2 ? 'on' : ''}`}>
      <div className="rl-phone-mini">
        <div className="rl-phone-top"><span>‹</span><b>Saturday, 5 June</b><span>⋯</span></div>
        <div className="rl-phone-days">{['3', '4', '5', '6', '7'].map((d) => <span key={d} className={d === '5' ? 'on' : ''}>{d}</span>)}</div>
        <ul>{DAY.map((r, i) => <li key={r.title} className={`${s.scene === 2 && s.n > i ? 'on' : ''} ${i === 0 && s.scene === 2 && s.n > DAY.length ? 'tap' : ''}`}><b>{r.time}</b><span>{r.title}<small>{r.sub}</small></span>{r.tag && <i className="rl-ok">{r.tag}</i>}</li>)}</ul>
        <div className={`rl-sheet ${s.scene === 2 && s.n > DAY.length ? 'on' : ''}`}>
          <span className="rl-sheet-grab" />
          <div className="rl-sheet-title"><b>Eiffel Tower</b><i className="rl-ok">Booked</i></div>
          <p className="rl-sheet-leave"><b>Leave the hotel 8:55 AM</b><span>Metro line 6 · 25 min</span></p>
          <dl><div><dt>Timed entry</dt><dd>9:30 AM · 4 tickets</dd></div><div><dt>Confirmation</dt><dd>T7K-2210</dd></div></dl>
          <p className="rl-sheet-prep">Bring light jackets: it&apos;s windy at the top.</p>
        </div>
      </div>
    </div>
    <div className={`rl-scene rl-scene-chat ${s.scene === 3 ? 'on' : ''}`}>
      <div className="rl-chat">
        <div className="rl-chat-hd">Paris trip 🇫🇷 <small>Mom, Sam, Maya, Leo</small></div>
        <div className={`rl-msg rl-them ${s.scene === 3 && s.n >= 1 ? 'on' : ''}`}><small>Mom</small>What&apos;s the plan for Saturday?</div>
        <div className={`rl-msg rl-me rl-link ${s.scene === 3 && s.n >= 2 ? 'on' : ''}`}>
          <span className="rl-link-card"><b>Paris and Normandy</b><span>8 days · roam</span></span>It&apos;s all in here 👇
        </div>
        <div className={`rl-msg rl-them ${s.scene === 3 && s.n >= 3 ? 'on' : ''}`}><small>Sam</small>Perfect. Eiffel at 9:30, got it 👍</div>
        <div className={`rl-chat-seen ${s.scene === 3 && s.n >= 4 ? 'on' : ''}`}><span className="rl-faces"><i>M</i><i>S</i><i>L</i></span>Opened by Mom, Sam and Leo</div>
      </div>
    </div>
    {done && <button className="rl-replay" onClick={() => setPlay((n) => n + 1)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>Replay</button>}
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
          <h2>Pricing</h2>
        </div>
        {/* One panel, two prices (30 Nov 2026): a white card beside a navy one clashed. */}
        <div className="rl-price-panel">
          <div className="rl-price-opt">
            <h3>Per trip</h3>
            <p className="rl-amt">$29.95</p>
          </div>
          <div className="rl-price-opt rl-price-year">
            <h3>Unlimited trips</h3>
            <p className="rl-amt">$70<span>/ year</span></p>
          </div>
        </div>
        <p className="rl-guests">Guests are always free.</p>
        <div className="rl-final-wrap"><button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button></div>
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

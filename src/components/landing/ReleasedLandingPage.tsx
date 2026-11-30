'use client';
import { useEffect, useRef, useState } from 'react';
import { Playfair_Display } from 'next/font/google';
import JourneySignIn from './JourneySignIn';
import { FUNNEL, funnelEvent, funnelSource } from '@/lib/funnel';
import { PARIS_DEMO_KEY } from '@/app/demo/storageKey';
import './connectorLanding.css';
import './roamLanding.css';

// The front page (30 Nov 2026 redesign). Copy follows Muse's review, which Brennan trusts over
// ChatGPT's: your AI plans it, Roam runs it, for the person organizing the group. Photos only
// from his own trips, never a face. The clickable demo is the Paris and Normandy example.
// Structure passes his "blur test" (squint from across the room and the sections still read):
// alternating light and dark bands, one big heading per band.
// Playfair is loaded here only: the app itself dropped it for DM Sans (24 Sep 2026).
const serif = Playfair_Display({ subsets: ['latin'], weight: ['500'], style: ['normal', 'italic'], variable: '--rl-serif', display: 'swap' });

const CONNECTOR_URL = 'https://roam-roan.vercel.app/api/mcp';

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
        <a href="#how">How it works</a><a href="#connect">Connect your AI</a><a href="#pricing">Pricing</a>
        <button className="rl-signin" onClick={signIn}>Sign in</button>
        <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey</button>
      </div>
    </div></nav>

    <header className="rl-hero" id="top">
      <span id="top-edge" className="rl-top-edge" aria-hidden />
      <div className="rl-hero-img" role="img" aria-label="Sunrise above the clouds, Haleakalā, Maui" />
      <div className="rl-wrap rl-hero-copy">
        <h1>Your AI plans the trip.<br />Roam <em>runs it.</em></h1>
        <p className="rl-lead">The place your group trip lives: stays, travel, bookings and deadlines on one map. Your AI builds it. Your group just opens it.</p>
        <div className="rl-ctas">
          <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button>
          <a className="rl-btn rl-ghost" href="#connect">Connect your AI</a>
        </div>
      </div>
      <span className="rl-credit">Haleakalā, Maui</span>
    </header>

    <main>
      <section className="rl-section rl-how" id="how"><div className="rl-wrap">
        <p className="rl-eyebrow">How it works</p>
        <h2>Three steps, <em>one link.</em></h2>
        <ol className="rl-steps">
          <li><span>1</span><h3>Connect Roam to your AI</h3><p>One link, one approval, in the AI you already use.</p></li>
          <li><span>2</span><h3>Plan in your AI</h3><p>It builds the trip in Roam: places, dates, travel, booking deadlines.</p></li>
          <li><span>3</span><h3>Share the trip</h3><p>Your group just opens it — no account, no AI of their own, always free.</p></li>
        </ol>
      </div></section>

      <section className="rl-section rl-planner" id="journey"><div className="rl-wrap">
        <div className="rl-planner-top">
          <div>
            <p className="rl-eyebrow">Try it</p>
            <h2>Everything the trip needs, <em>in one place.</em></h2>
            <ul className="rl-checks">
              <li>Multi-stop trips, with the travel between stops</li>
              <li>The whole journey on one map</li>
              <li>Booking deadlines: ticket releases, check-ins, booking windows</li>
              <li>What&apos;s booked, and what&apos;s still open</li>
            </ul>
          </div>
        </div>
        <div className="rl-demo-bar">
          <p>An 8-day family trip to Paris and Normandy. Click anything.</p>
          <div className="rl-toggle" role="group" aria-label="Sample journey view">
            <button className="rl-btn rl-line" aria-pressed={view === 'week'} onClick={() => pick('week')}>Try the planner →</button>
            <button className="rl-btn rl-line" aria-pressed={view === 'day'} onClick={() => pick('day')}>See mobile demo</button>
            <button className="rl-btn rl-reset" onClick={startOver}>↺ Start over</button>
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
          <div className="rl-conn">
            <label className="rl-conn-label" htmlFor="connector-url">Connector link</label>
            <div className="rl-copy"><input ref={connector} id="connector-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} /><button className="rl-btn rl-gold" onClick={copyConnector}>Copy</button></div>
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

      <section className="rl-section rl-trips" id="trips"><div className="rl-wrap">
        <p className="rl-eyebrow">Who it&apos;s for</p>
        <h2>Built for the person <em>holding it together.</em></h2>
        <p className="rl-sub">Groups, several stops, and one person who has to know where everyone sleeps tonight.</p>
        <div className="rl-cards">
          <article><div className="rl-ph"><img src="/landing/trip-marrakech.jpg" alt="Jemaa el-Fnaa, Marrakech" loading="lazy" /></div><h3>Marrakech to the Sahara</h3><p>Friends · 3 stops · a long drive to the dunes — one plan.</p></article>
          <article><div className="rl-ph"><img src="/landing/trip-croatia.jpg" alt="Yachts in a Croatian harbour" loading="lazy" /></div><h3>Sailing the Croatian islands</h3><p>A boat of friends · a new harbour most nights — one plan.</p></article>
          <article><div className="rl-ph"><img src="/landing/trip-jungle.jpg" alt="Green hills in the Dominican Republic" loading="lazy" /></div><h3>Punta Cana with three kids</h3><p>A family of five · three kids under eight — one plan.</p></article>
        </div>
      </div></section>

      <section className="rl-section rl-pricing" id="pricing"><div className="rl-wrap">
        <p className="rl-eyebrow">The organizer pays. Guests are always free.</p>
        <h2>Pay per trip or per year.</h2>
        <div className="rl-prices">
          <article><h3>One trip</h3><p className="rl-amt">$29.95<span>per trip</span></p><p>One journey, with your group.</p></article>
          <article><h3>A year of Roam</h3><p className="rl-amt">$70<span>per year</span></p><p>Every trip you organize.</p></article>
        </div>
      </div></section>

      <section className="rl-closing">
        <div className="rl-closing-img" role="img" aria-label="Sand dunes of the Sahara, Morocco" />
        <div className="rl-wrap">
          <h2>Let your AI plan it. Let Roam run it.</h2>
          <p>Your group just opens the trip. Nothing to install, nothing to sign up for.</p>
          <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button>
        </div>
      </section>
    </main>
    <footer className="rl-footer"><div className="rl-wrap"><span className="rl-mark">Roam</span><div><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></div></footer>
    <dialog ref={auth} className="roam-auth" aria-labelledby="auth-title" onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) auth.current?.close(); } }}>
      <button className="roam-auth-close" aria-label="Close sign-in" onClick={() => auth.current?.close()}>Close</button>
      {signInFailed && <p role="alert" className="px-8 pt-4 text-sm">Sign-in didn’t finish. Please try again.</p>}
      <JourneySignIn />
    </dialog>
  </div>;
}

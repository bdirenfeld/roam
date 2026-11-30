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
// Playfair is loaded here only: the app itself dropped it for DM Sans (24 Sep 2026).
const serif = Playfair_Display({ subsets: ['latin'], weight: ['500'], style: ['normal', 'italic'], variable: '--rl-serif', display: 'swap' });

const CONNECTOR_URL = 'https://roam-roan.vercel.app/api/mcp';

/** openSignIn: arrived from a page that needs sign-in (a trip link, the connector's approval), which comes back after it. */
export default function ReleasedLandingPage({ signInFailed = false, openSignIn = false }: { signInFailed?: boolean; openSignIn?: boolean }) {
  const auth = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'week' | 'day'>('week');
  const [run, setRun] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');
  const connector = useRef<HTMLInputElement>(null);
  useEffect(() => {
    funnelSource(window.location.search);
    funnelEvent(FUNNEL.landingView);
    if (window.innerWidth < 760) setView('day');
    if (signInFailed || openSignIn) auth.current?.showModal();
    // "Plan a journey" inside the sample asks for sign-in here (demo/DemoClient).
    const onMessage = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === 'roam-demo-signin') auth.current?.showModal(); };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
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
    <nav className="rl-nav" aria-label="Main navigation"><div className="rl-wrap">
      <a href="/" className="rl-mark" aria-label="Roam home">Roam</a>
      <div className="rl-links">
        <a href="#how">How it works</a><a href="#journey">Example trip</a><a href="#connect">Connect your AI</a><a href="#pricing">Pricing</a>
        <button className="rl-signin" onClick={signIn}>Sign in</button>
        <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey</button>
      </div>
    </div></nav>

    <header className="rl-hero">
      <div className="rl-hero-img" role="img" aria-label="Sunrise above the clouds, Haleakalā, Maui" />
      <div className="rl-wrap rl-hero-copy">
        <h1>Your AI plans the trip.<br />Roam <em>runs it.</em></h1>
        <p className="rl-lead">Roam is the trip layer for your AI. Connect it once, and your AI builds the plan where your group actually uses it — flights, stays, travel between them, deadlines, one map. No booking commissions. Ever.</p>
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
          <li><span>3</span><h3>Share the trip</h3><p>Your group just opens it. Guests are always free.</p></li>
        </ol>
      </div></section>

      <section className="rl-section rl-planner" id="journey"><div className="rl-wrap">
        <div className="rl-planner-top">
          <div>
            <h2>Everything the trip needs,<br /><em>in one place.</em></h2>
            <p className="rl-sub">An 8-day family trip to Paris and Normandy, the way the organizer sees it. Click anything.</p>
            <ul className="rl-checks">
              <li>Multi-stop trips, with the travel between stops</li>
              <li>The whole journey on one map</li>
              <li>Booking deadlines: ticket releases, check-ins, booking windows</li>
              <li>What&apos;s booked, and what&apos;s still open</li>
            </ul>
          </div>
          <div className="rl-toggle" role="group" aria-label="Sample journey view">
            <button className="rl-btn rl-line" aria-pressed={view === 'week'} onClick={() => pick('week')}>Try the planner →</button>
            <button className="rl-btn rl-line" aria-pressed={view === 'day'} onClick={() => pick('day')}>See mobile demo</button>
          </div>
        </div>
        <div className={`rl-stage ${view === 'day' ? 'rl-phone' : ''}`}><div className="rl-browser">
          <div className="rl-bar"><i /><i /><i /><span>Paris and Normandy · 8 days</span></div>
          <iframe key={`${view}-${run}`} src={`/demo?view=${view}`} title="Interactive Roam sample journey" loading="lazy" />
        </div></div>
        <div className="rl-demo-foot"><span>Explore an eight-day journey through Paris and Normandy. Move between days, open the map, see how it fits together. <button className="rl-reset" onClick={startOver}>Start over</button></span><a href={`/demo?view=${view}`} target="_blank" rel="noreferrer" onClick={() => funnelEvent(FUNNEL.landingDemo)}>Open sample journey</a></div>
      </div></section>

      <section className="rl-section rl-ai" id="connect"><div className="rl-wrap rl-ai-grid">
        <div>
          <p className="rl-eyebrow">Works with your AI</p>
          <h2>Already planning in <em>ChatGPT or Claude?</em></h2>
          <p className="rl-sub">Connect Roam, and your AI builds the trip directly in Roam — places, dates, travel between them, and the deadlines that matter — on a map your whole group can open. No copy-pasting. No spreadsheets.</p>
          <label className="rl-conn-label" htmlFor="connector-url">Connector link</label>
          <div className="rl-copy"><input ref={connector} id="connector-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} /><button className="rl-btn rl-gold" onClick={copyConnector}>Copy</button></div>
          <p className="rl-copy-status" role="status">{copyStatus || 'Add it to your AI as a custom connector, sign in to Roam, then ask for the trip.'}</p>
        </div>
        <div className="rl-flow">
          <div className="rl-bubble"><div className="rl-who"><i />Your AI</div><p>Plan a week in Rome for the two of us, with the Vatican booked and an easy first day.</p></div>
          <span className="rl-arrow">→</span>
          <div className="rl-roamcard"><div className="rl-hd">Roam</div><img src="/landing/trip-pantheon.jpg" alt="The Pantheon, Rome" loading="lazy" /><div className="rl-bd"><b>Rome</b><small>April · 2 travellers</small><span>✓ Everything&apos;s booked</span></div></div>
        </div>
      </div></section>

      <section className="rl-section rl-center" id="trips"><div className="rl-wrap">
        <h2>Built for the person <em>holding it together.</em></h2>
        <p className="rl-sub">Groups, several stops, and one person who has to know where everyone sleeps tonight.</p>
        <div className="rl-cards">
          <article><div className="rl-ph"><img src="/landing/trip-marrakech.jpg" alt="Jemaa el-Fnaa, Marrakech" loading="lazy" /></div><h3>Marrakech to the Sahara</h3><p>Friends · 3 stops · a long drive to the dunes — one plan.</p></article>
          <article><div className="rl-ph"><img src="/landing/trip-croatia.jpg" alt="Yachts in a Croatian harbour" loading="lazy" /></div><h3>Sailing the Croatian islands</h3><p>A boat of friends · a new harbour most nights — one plan.</p></article>
          <article><div className="rl-ph"><img src="/landing/trip-jungle.jpg" alt="Green hills in the Dominican Republic" loading="lazy" /></div><h3>Punta Cana with three kids</h3><p>A family of five · three kids under eight — one plan.</p></article>
        </div>
      </div></section>

      <section className="rl-section rl-center rl-pricing" id="pricing"><div className="rl-wrap">
        <p className="rl-eyebrow">The organizer pays. Guests are always free.</p>
        <h2>Pay per trip or per year.</h2>
        <div className="rl-prices">
          <article><h3>One trip</h3><p className="rl-amt">$29.95<span>per trip</span></p><p>One journey, with your group.</p></article>
          <article><h3>A year of Roam</h3><p className="rl-amt">$70<span>per year</span></p><p>Every trip you organize.</p></article>
        </div>
        <p className="rl-note">No booking commissions. Ever.</p>
      </div></section>

      <section className="rl-closing">
        <div className="rl-closing-img" role="img" aria-label="Sand dunes of the Sahara, Morocco" />
        <div className="rl-wrap">
          <h2>Let your AI plan it. Let Roam run it.</h2>
          <p>One link for the whole group, from the first idea to the last train home.</p>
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

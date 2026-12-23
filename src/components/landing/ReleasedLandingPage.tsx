'use client';
import { useEffect, useRef, useState } from 'react';
import { Playfair_Display } from 'next/font/google';
import JourneySignIn from './JourneySignIn';
import { FUNNEL, funnelEvent, funnelSource } from '@/lib/funnel';
import { HERO_LAST_KEY, HERO_PHOTOS, pickHero, type HeroPhoto } from '@/lib/landing/heroPhotos';
import { DEMO_STORAGE_KEY, EXAMPLES, OLD_STORAGE_KEYS, type ExampleKey } from '@/app/demo/storageKey';
import './connectorLanding.css';
import './roamLanding.css';

import { LIVE_SITE } from '@/lib/siteUrl';

// The front page (30 Nov 2026). Four shapes, each passing Brennan's blur test: the hero shows the
// product working (a prompt goes in, the trip builds, the group opens it), then the clickable
// Paris demo, then how your AI connects, then pricing. Copy follows Muse: lead with the trip,
// the AI second. Photos only from his own trips, never a face.
// Playfair is loaded here only: the app itself dropped it for DM Sans (24 Sep 2026).
const serif = Playfair_Display({ subsets: ['latin'], weight: ['500'], style: ['normal', 'italic'], variable: '--rl-serif', display: 'swap' });

const CONNECTOR_URL = `${LIVE_SITE}/api/mcp`;

// The Unlimited price card: six of his trips tiled, "every trip" in one picture.
const UNLIMITED_TILES = ['sydney', 'sahara-dunes', 'kyoto-pavilion', 'lake-louise', 'rome', 'singapore'].map((n) => `/landing/hero-${n}.jpg`);

// The example trips above the demo (1 Dec 2026): a tap swaps the trip in the frame. The picture is
// each place's own Google photo through the demo's photo route.
const EXAMPLE_TILES: Record<ExampleKey, { name: string; line: string; photo: string }> = {
  paris: { name: 'Paris and Normandy', line: '8 days · a family of four', photo: 'ChIJLU7jZClu5kcR4PcOOO6p3I0' },
  italy: { name: 'Tuscany and Rome', line: '11 days · three generations, seven people', photo: 'ChIJ9S_ivwNUKhMR9fGqh4RDkVU' },
  cruise: { name: 'Mediterranean cruise', line: '13 days · six ports, Lake Como after', photo: 'ChIJV2MEgyvw1BIRNeTbGUmHXbY' },
  japan: { name: 'Bachelor trip, Japan', line: '7 days · eight friends from three cities', photo: 'ChIJ_fmKgRPnAGARkKWLtCYTu7g' },
};

// The hero loop (30 Nov 2026): the story Brennan asked for, in the app's own look, on the Paris
// example. A request goes to your AI, the week builds in the planner, it narrows to the day on a
// phone, then the group chat: "What's the plan?" is answered with the Roam link, and they open it.
const PROMPT = 'Plan 8 days in Paris and Normandy for the four of us.';
const WEEK = [
  { day: 'Thu', blocks: [{ top: 70, h: 14, t: 'Fly to Paris', c: 'grey' }] },
  { day: 'Fri', blocks: [{ top: 16, h: 9, t: 'Train to hotel', c: 'leg' }, { top: 44, h: 12, t: 'Jardin du Luxembourg', c: 'teal' }, { top: 62, h: 9, t: 'Breizh Café', c: 'food' }] },
  { day: 'Sat', blocks: [{ top: 12, h: 18, t: 'Eiffel Tower ✓', c: 'teal' }, { top: 36, h: 14, t: 'Champ de Mars', c: 'teal' }, { top: 62, h: 9, t: 'Bouillon Chartier', c: 'food' }] },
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

// Connect your AI (3 Dec 2026, mock approved): your AI's chat building the trip in Roam, in place
// of a day screenshot that read as an empty calendar. The steps tick in once the section is seen.
const AI_STEPS: [string, string][] = [
  ['Created the trip', 'Jun 3 – 10'],
  ['Added 24 places across 8 days', 'Eiffel Tower, Bayeux…'],
  ['Flights there and back', 'YYZ ⇄ CDG'],
  ['Two hotels', 'Le Marais · Bayeux'],
  ['Trains and drives between', 'Paris → Bayeux'],
];

function AiChat() {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={`rl-aic${on ? ' on' : ''}`} role="img" aria-label="Your AI, connected to Roam, plans 8 days in Paris and Normandy: it creates the trip, adds 24 places, flights, two hotels and the trains between, then hands you the trip to open in Roam.">
      <div className="rl-aic-hd"><b><span className="rl-aic-spark">✦</span>Your AI</b><span className="rl-aic-pill"><i />Roam connected</span></div>
      <div className="rl-aic-body">
        <div className="rl-aic-me">{PROMPT}</div>
        <div className="rl-aic-ai rl-aic-in" style={{ transitionDelay: '.5s' }}>On it. I&apos;m building it in Roam.</div>
        <div className="rl-aic-steps rl-aic-in" style={{ transitionDelay: '.9s' }}>
          <div className="rl-aic-via">Working in <em>Roam</em></div>
          {AI_STEPS.map(([what, detail], i) => (
            <div key={what} className="rl-aic-step rl-aic-in" style={{ transitionDelay: `${1.3 + i * 0.55}s` }}><span className="rl-aic-ok">✓</span>{what}<small>{detail}</small></div>
          ))}
        </div>
        <div className="rl-aic-card rl-aic-in" style={{ transitionDelay: `${1.5 + AI_STEPS.length * 0.55}s` }}><span className="rl-aic-tile">Roam</span><div><b>Paris and Normandy</b><span>Jun 3 – 10 · 8 days · 4 people</span></div><span className="rl-aic-open">Open in Roam</span></div>
        <div className="rl-aic-ai rl-aic-in" style={{ transitionDelay: `${1.9 + AI_STEPS.length * 0.55}s` }}>It&apos;s all in Roam. Tell me anything you want changed.</div>
      </div>
      <div className="rl-aic-input">Reply…</div>
    </div>
  );
}

function HeroLoop({ onOpenTrip }: { onOpenTrip: () => void }) {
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
          <p className="rl-sheet-leave"><b>Leave the hotel 8:55 AM</b><span>Metro · 25 min</span></p>
          <dl><div><dt>Timed entry</dt><dd>9:30 AM · 4 tickets</dd></div><div><dt>Confirmation</dt><dd>T7K-2210</dd></div></dl>
          <p className="rl-sheet-prep">Bring light jackets: it&apos;s windy at the top.</p>
        </div>
      </div>
    </div>
    <div className={`rl-scene rl-scene-chat ${s.scene === 3 ? 'on' : ''}`}>
      <div className="rl-chat">
        <div className="rl-chat-hd">Paris trip 🇫🇷 <small>Sam, Maya, Leo</small></div>
        <div className={`rl-msg rl-them ${s.scene === 3 && s.n >= 1 ? 'on' : ''}`}><small>Maya</small>What&apos;s the plan for Saturday?</div>
        <div className={`rl-msg rl-me rl-link ${s.scene === 3 && s.n >= 2 ? 'on' : ''}`}>
          {/* The shared link opens the trip (1 Dec 2026): down to the demo, on Paris. */}
          <a className="rl-link-card" href="#journey" onClick={onOpenTrip}><b>Paris and Normandy</b><span>8 days · roam</span></a>It&apos;s all in here 👆
        </div>
        <div className={`rl-msg rl-them ${s.scene === 3 && s.n >= 3 ? 'on' : ''}`}><small>Sam</small>Perfect. Eiffel at 9:30, got it 👍</div>
        <div className={`rl-chat-seen ${s.scene === 3 && s.n >= 4 ? 'on' : ''}`}><span className="rl-faces"><i>S</i><i>M</i><i>L</i></span>Opened by Sam, Maya and Leo</div>
      </div>
    </div>
    {done && <button className="rl-replay" onClick={() => setPlay((n) => n + 1)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>Replay</button>}
  </div>;
}

// The hero photo: a random one of his trip photos each visit, never last visit's (lib/landing/heroPhotos).
// Picked after mount so the server and browser agree; it fades in once loaded, so no photo flashes first.
function HeroPhotoBg() {
  const [photo, setPhoto] = useState<HeroPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let last: number | null = null;
    try { const v = localStorage.getItem(HERO_LAST_KEY); if (v) last = Number(v); } catch { /* private mode */ }
    const i = pickHero(HERO_PHOTOS.length, Number.isInteger(last) ? last : null, Math.random());
    try { localStorage.setItem(HERO_LAST_KEY, String(i)); } catch { /* private mode */ }
    const p = HERO_PHOTOS[i];
    const img = new Image();
    img.onload = () => setLoaded(true);
    img.onerror = () => setLoaded(true);
    img.src = p.src;
    setPhoto(p);
  }, []);
  return <div className={`rl-hero-img ${loaded ? 'on' : ''}`} role="img" aria-label={photo?.alt ?? 'A trip photo'}
    style={photo ? { backgroundImage: `url(${photo.src})` } : undefined} />;
}

/** openSignIn: arrived from a page that needs sign-in (a trip link, the connector's approval), which comes back after it. */
export default function ReleasedLandingPage({ signInFailed = false, openSignIn = false }: { signInFailed?: boolean; openSignIn?: boolean }) {
  const auth = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'week' | 'day'>('week');
  const [run, setRun] = useState(0);
  const [example, setExample] = useState<ExampleKey>('paris');
  const [scrolled, setScrolled] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const connector = useRef<HTMLInputElement>(null);
  useEffect(() => {
    funnelSource(window.location.search);
    funnelEvent(FUNNEL.landingView);
    if (window.innerWidth < 760) setView('day');
    if (signInFailed || openSignIn) auth.current?.showModal();
    // "Plan a journey" inside the sample asks for sign-in here (demo/DemoClient).
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'roam-demo-signin') auth.current?.showModal();
      // The journey switcher inside the demo changed the trip: light up its tile.
      if (e.data?.type === 'roam-demo-trip' && EXAMPLES.some((x) => x.key === e.data.trip)) setExample(e.data.trip);
    };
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
  const startOver = () => { try { for (const k of [DEMO_STORAGE_KEY, ...OLD_STORAGE_KEYS]) sessionStorage.removeItem(k); } catch { /* nothing kept */ } setRun((n) => n + 1); };
  const pickExample = (k: ExampleKey) => { setExample(k); funnelEvent(FUNNEL.landingDemo); };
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
        <a href="#journey">How it works</a><a href="#connect">Connect your AI</a><a href="#pricing">Pricing</a>
        <button className="rl-btn rl-gold" onClick={signIn}>Sign in</button>
      </div>
    </div></nav>

    <header className="rl-hero" id="top">
      <span id="top-edge" className="rl-top-edge" aria-hidden />
      <HeroPhotoBg />
      <div className="rl-wrap rl-hero-grid">
        <div className="rl-hero-copy">
          <h1><span className="rl-nowrap">All of the trip.</span><br /><em className="rl-nowrap">None of the friction.</em></h1>
          <p className="rl-lead">Everything you came to do, at the right time,{" "}<br />without the scramble.</p>
          <div className="rl-ctas">
            <button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button>
            <a className="rl-btn rl-ghost" href="#journey">Try the example</a>
          </div>
        </div>
        <HeroLoop onOpenTrip={() => pickExample('paris')} />
      </div>
    </header>

    <main>
      <section className="rl-section rl-planner" id="journey"><div className="rl-wrap">
        {/* One piece (1 Dec 2026, "looks disjointed"): the heading, then one bar on the demo with the
            trips as tabs and the computer / phone switch on the right. */}
        <div className="rl-demo-head">
          <h2>Explore a <em>real trip.</em></h2>
          <p className="rl-sub">{EXAMPLE_TILES[example].line}</p>
        </div>
        <div className="rl-demo-bar">
          <div className="rl-tabs" role="tablist" aria-label="Example trips">
            {EXAMPLES.map((x) => <button key={x.key} role="tab" aria-selected={example === x.key} className={`rl-tab ${example === x.key ? 'on' : ''}`} onClick={() => pickExample(x.key)}>{EXAMPLE_TILES[x.key].name}</button>)}
          </div>
          <div className="rl-demo-controls">
            <div className="rl-switch" role="group" aria-label="Sample journey view" data-view={view}>
              <button aria-pressed={view === 'week'} aria-label="Computer" title="Computer" onClick={() => pick('week')}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2.5" y="4" width="19" height="12.5" rx="2" /><path d="M8 20.5h8M12 16.5v4" /></svg>
              </button>
              <button aria-pressed={view === 'day'} aria-label="Phone" title="Phone" onClick={() => pick('day')}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
              </button>
              <span className="rl-switch-knob" aria-hidden />
            </div>
            <button className="rl-refresh" onClick={startOver} aria-label="Start over" title="Start over">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
            </button>
          </div>
        </div>
        <div className={`rl-stage ${view === 'day' ? 'rl-phone' : ''}`}><div className="rl-browser">
          <div className="rl-bar"><i /><i /><i /></div>
          <iframe key={`${view}-${run}`} src={`/demo?view=${view}&trip=${example}`} title="Interactive Roam sample journey" loading="lazy" />
        </div></div>
      </div></section>

      <section className="rl-section rl-ai" id="connect"><div className="rl-wrap rl-ai-grid">
        <div>
          <h2>Plan your trip with Claude, ChatGPT or&nbsp;Muse.</h2>
          <p className="rl-sub">Use Roam&apos;s MCP connector to help plan your entire trip. Whatever AI tool you use, Roam can connect and modify the&nbsp;trip.</p>
          <div className="rl-conn">
            <label className="rl-conn-label" htmlFor="connector-url">Connector link</label>
            <input ref={connector} id="connector-url" className="rl-conn-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} />
            <button className="rl-btn rl-gold rl-conn-copy" onClick={copyConnector}>Copy link</button>
            {/* The one step people miss (1 Dec 2026): an AI given the link in chat can add it itself. */}
            <p className="rl-copy-status" role="status">{copyStatus || 'Paste it into your AI and say "add this as a connector."'}</p>
          </div>
        </div>
        <div className="rl-flow">
          <AiChat />
        </div>
      </div></section>

      <section className="rl-section rl-pricing" id="pricing"><div className="rl-wrap">
        {/* One quiet line (1 Dec 2026): the price panel read as a hard sell. */}
        <div className="rl-pricing-head"><p className="rl-eyebrow">Pricing</p><h2>One trip, or <em>every trip.</em></h2></div>
        <div className="rl-tiers">
          {/* Postcards (3 Dec 2026): each price on one of his trip photos; Unlimited tiles six trips.
              No place names on them (4 Dec 2026): a label read as if the price were for that destination. */}
          <div className="rl-tier" style={{ backgroundImage: 'url(/landing/hero-lombok-pool.jpg)', backgroundPosition: '60% 50%' }}>
            <div className="rl-tier-in"><h3>First trip</h3><p className="rl-tier-amt">Free</p><p className="rl-tier-note">Your first group trip, on us.</p></div>
          </div>
          <div className="rl-tier" style={{ backgroundImage: 'url(/landing/hero-iguazu.jpg)', backgroundPosition: '70% 50%' }}>
            <div className="rl-tier-in"><h3>Per trip</h3><p className="rl-tier-amt">$29.95</p><p className="rl-tier-note">One journey, with your group.</p></div>
          </div>
          <div className="rl-tier">
            <div className="rl-tier-grid" aria-hidden>
              {UNLIMITED_TILES.map((src) => <i key={src} style={{ backgroundImage: `url(${src})` }} />)}
            </div>
            <div className="rl-tier-in"><h3>Unlimited</h3><p className="rl-tier-amt">$70<span> / year</span></p><p className="rl-tier-note">Every trip you organize.</p></div>
          </div>
        </div>
        <p className="rl-guests">The organizer pays. Guests are always free.</p>
        <div className="rl-final-wrap"><button className="rl-btn rl-gold" onClick={signIn}>Plan a journey →</button></div>
        {/* Footer folded into pricing (1 Dec 2026): a separate bar made the page longer for two links. */}
        <p className="rl-legal"><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
      </div></section>
    </main>
    
    <dialog ref={auth} className="roam-auth" aria-labelledby="auth-title" onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) auth.current?.close(); } }}>
      <button className="roam-auth-close" aria-label="Close sign-in" onClick={() => auth.current?.close()}>Close</button>
      {signInFailed && <p role="alert" className="px-8 pt-4 text-sm">Sign-in didn’t finish. Please try again.</p>}
      <JourneySignIn />
    </dialog>
  </div>;
}

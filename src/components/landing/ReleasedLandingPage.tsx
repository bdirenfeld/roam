'use client';
import { useEffect, useRef, useState } from 'react';
import JourneySignIn from './JourneySignIn';
import { FUNNEL, funnelEvent, funnelSource } from '@/lib/funnel';
import './connectorLanding.css';

const CONNECTOR_URL = 'https://roam-roan.vercel.app/api/mcp';

/** openSignIn: arrived from a page that needs sign-in (a trip link, the connector's approval), which comes back after it. */
export default function ReleasedLandingPage({ signInFailed = false, openSignIn = false }: { signInFailed?: boolean; openSignIn?: boolean }) {
  const auth = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'week' | 'day'>('week');
  const [copyStatus, setCopyStatus] = useState('');
  const connector = useRef<HTMLInputElement>(null);
  useEffect(() => {
    funnelSource(window.location.search);
    funnelEvent(FUNNEL.landingView);
    if (signInFailed || openSignIn) auth.current?.showModal();
  }, [signInFailed, openSignIn]);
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
  return <div className="connector-landing">
    <header className="roam-header">
      <nav className="roam-nav" aria-label="Main navigation">
        <a href="/" className="roam-wordmark" aria-label="Roam home">roam</a>
        <div><a href="#journey">Explore a journey</a><a href="#pricing">Pricing</a><button onClick={() => auth.current?.showModal()}>Sign in</button></div>
      </nav>
      <div className="roam-hero">
        <div className="roam-premise">
          <p className="roam-eyebrow">The trip layer for your AI</p>
          <h1>Plan your trip in<br className="desktop-break" /> the AI you choose.</h1>
          <p className="roam-lead">Give your AI the tools to plan the whole trip.</p>
          <a className="roam-demo-link" href="#journey">Explore an example journey</a>
        </div>
        <section className="roam-connect" id="connect" aria-labelledby="connect-title">
          <p className="roam-eyebrow">Connect Roam</p>
          <h2 id="connect-title">Connect your AI to Roam.</h2>
          <label htmlFor="connector-url">Connector link</label>
          <div className="roam-copy"><input ref={connector} id="connector-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} /><button onClick={copyConnector}>Copy</button></div>
          <p className="roam-copy-status" role="status">{copyStatus}</p>
          <ol className="roam-steps">
            <li><strong>Add it as a custom connector</strong></li>
            <li><strong>Sign in to Roam</strong></li>
            <li><strong>Ask for the trip</strong></li>
          </ol>
          <p className="roam-connect-note">Needs an AI plan with custom connectors.</p>
        </section>
      </div>
    </header>
    <main>
      <section className="roam-planning roam-section" aria-labelledby="planning-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">How it works</p><h2 id="planning-title">Your AI plans. Roam holds the trip.</h2></div></div>
        <blockquote className="roam-planning-brief">“We have a week in Tuscany with the kids and my parents. The villa is booked. We want a day in Florence, good food and some quiet afternoons. Help me put the week together.”</blockquote>
        <ol className="roam-planning-steps">
          <li><h3>It reads what’s decided.</h3><p>Dates, stays, bookings, deadlines.</p></li>
          <li><h3>It works out what fits.</h3><p>Real travel times, opening hours, overlaps.</p></li>
          <li><h3>It saves the plan, and keeps changing it.</h3><p>“Make Wednesday quieter.”</p></li>
        </ol>
      </section>
      <section className="roam-capabilities roam-section" aria-labelledby="capabilities-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">Planning through the connector</p><h2 id="capabilities-title">What you can ask it to do.</h2></div></div>
        <div className="roam-request-list">
          <article><div><h3>Find places and plan the days</h3><blockquote>“Find restaurants near our hotel and add one for Friday dinner.”</blockquote></div></article>
          <article><div><h3>Work out how to get there</h3><blockquote>“Compare driving to Florence with driving to a station and taking the train.”</blockquote></div></article>
          <article><div><h3>Change the plan</h3><blockquote>“Move the museum to Thursday morning. Leave Wednesday afternoon free.”</blockquote></div></article>
          <article><div><h3>Keep the budget up to date</h3><blockquote>“The villa is $3,600 for the week. Update the budget and show the cost per person.”</blockquote></div></article>
          <article><div><h3>Record what’s booked</h3><blockquote>“The museum tickets are booked. Save this confirmation number.”</blockquote></div></article>
          <article><div><h3>Save booking deadlines</h3><blockquote>“Add the ticket-release date and time from these booking instructions.”</blockquote></div></article>
        </div>
        <p className="roam-capability-note">You book. Your AI records it.</p>
      </section>

      <section className="roam-journey roam-section" id="journey" aria-labelledby="journey-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">The trip in Roam</p><h2 id="journey-title">Here’s the itinerary.</h2></div></div>
        <div className="roam-demo-bar"><div role="group" aria-label="Sample journey view"><button aria-pressed={view === 'week'} onClick={() => { setView('week'); funnelEvent(FUNNEL.landingDemo); }}>Day-by-day plan</button><button aria-pressed={view === 'day'} onClick={() => { setView('day'); funnelEvent(FUNNEL.landingDemo); }}>On the trip</button></div><a href={`/demo?view=${view}`} target="_blank" rel="noreferrer" onClick={() => funnelEvent(FUNNEL.landingDemo)}>Open sample journey</a></div>
        <div className={`roam-demo-surface ${view === 'day' ? 'roam-demo-mobile' : ''}`}><iframe key={view} src={`/demo?view=${view}`} title="Interactive Roam sample journey" loading="lazy" /></div>
        <p className="roam-demo-caption">Sample trip. No account needed.</p>
        <div className="roam-details">
          <article><h3>When to leave</h3><p>Every ride, with its time.</p></article>
          <article><h3>Booked or still open</h3><p>And the date to book by.</p></article>
          <article><h3>One link for the group</h3><p>Guests are always free.</p></article>
        </div>
      </section>
      <section className="roam-model-choice roam-section" aria-labelledby="model-title">
        <h2 id="model-title">Use the AI you prefer.</h2>
        <p>Any assistant that takes custom connectors. As it gets better, so does your trip.</p>
      </section>
      <section className="roam-pricing roam-section" id="pricing" aria-labelledby="pricing-title">
        <div><p className="roam-eyebrow">The organizer pays. Guests are always free.</p><h2 id="pricing-title">Pay per trip or per year.</h2></div>
        <div className="roam-prices"><article><h3>One trip</h3><p className="roam-price">$29.95<span>per trip</span></p><p>One journey, with your group.</p></article><article><h3>A year of Roam</h3><p className="roam-price">$70<span>per year</span></p><p>Every trip you organize.</p></article><a className="roam-primary" href="#connect">Connect Roam</a></div>
      </section>
      <section className="roam-neutral roam-section"><h2>No booking commissions. Ever.</h2><p>Book wherever you like. Nothing in your trip is paid placement.</p><a href="#connect" className="roam-primary">Add Roam to your AI</a></section>
    </main>
    <footer className="roam-footer"><span className="roam-wordmark">roam</span><span>The trip layer for your AI.</span><div><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></footer>
    <dialog ref={auth} className="roam-auth" aria-labelledby="auth-title" onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) auth.current?.close(); } }}>
      <button className="roam-auth-close" aria-label="Close sign-in" onClick={() => auth.current?.close()}>Close</button>
      {signInFailed && <p role="alert" className="px-8 pt-4 text-sm">Sign-in didn’t finish. Please try again.</p>}
      <JourneySignIn />
    </dialog>
  </div>;
}

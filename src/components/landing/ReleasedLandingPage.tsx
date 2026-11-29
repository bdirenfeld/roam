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
      setCopyStatus('Connector URL copied. Add it to your AI to continue.');
    } catch {
      connector.current?.focus();
      connector.current?.select();
      setCopyStatus('Select and copy the URL above.');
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
          <p className="roam-description">Tell your AI what you want from the trip. With Roam connected, it can work through the options, check routes and timing, build the itinerary and update the budget. The plan is saved in Roam for you and your group.</p>
          <a className="roam-demo-link" href="#journey">Explore an example journey</a>
        </div>
        <section className="roam-connect" id="connect" aria-labelledby="connect-title">
          <p className="roam-eyebrow">Connect Roam</p>
          <h2 id="connect-title">Connect your AI to Roam.</h2>
          <label htmlFor="connector-url">MCP connector URL</label>
          <div className="roam-copy"><input ref={connector} id="connector-url" value={CONNECTOR_URL} readOnly onFocus={e => e.target.select()} /><button onClick={copyConnector}>Copy URL</button></div>
          <p className="roam-copy-status" role="status">{copyStatus}</p>
          <ol className="roam-steps">
            <li><strong>Add Roam to your AI</strong><span>Use the URL in your AI’s custom connector setup.</span></li>
            <li><strong>Log in to Roam</strong><span>Authorize the connection when prompted.</span></li>
            <li><strong>Start planning</strong><span>Give it your dates, who’s coming and any plans you already have.</span></li>
          </ol>
          <p className="roam-connect-note">Custom connector availability depends on your AI account.</p>
        </section>
      </div>
    </header>
    <main>
      <section className="roam-planning roam-section" aria-labelledby="planning-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">How it works</p><h2 id="planning-title">Your AI works through the choices.<br />Roam gives it the trip details and tools.</h2></div></div>
        <blockquote className="roam-planning-brief">“We have a week in Tuscany with the kids and my parents. The villa is booked. We want a day in Florence, good food and some quiet afternoons. Help me put the week together.”</blockquote>
        <p className="roam-example-label">An example starting point. Here’s how your AI can use Roam to work on it.</p>
        <ol className="roam-planning-steps">
          <li><h3>Start with what’s already decided.</h3><p>Your AI reads the dates, stays, activities, bookings and deadlines already in Roam. You discuss the interests, pace and budget it should plan around.</p></li>
          <li><h3>Work out what fits.</h3><p>It can look up places, compare driving and train routes, and arrange the days. Roam returns travel durations and flags scheduling overlaps or conflicts with available opening hours, so the AI can revise its choices.</p></li>
          <li><h3>Save the plan and keep changing it.</h3><p>The AI writes places, travel legs, times and costs into Roam. Ask for a quieter Wednesday or a different hotel and it can read the current trip, work through the change and update it.</p></li>
        </ol>
      </section>
      <section className="roam-capabilities roam-section" aria-labelledby="capabilities-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">Planning through the connector</p><h2 id="capabilities-title">What you can ask it to do.</h2></div><p>These tools let your AI handle the planning details in the same conversation. Ask for a whole itinerary or change one part of it.</p></div>
        <div className="roam-request-list">
          <article><div><h3>Find places and plan the days</h3><blockquote>“Find restaurants near our hotel and add one for Friday dinner.”</blockquote></div><p>Search Google Places, save ideas to the map or add them to a day. Roam brings in addresses, photos and available opening hours, and reports hours conflicts and overlaps when stops are scheduled.</p></article>
          <article><div><h3>Work out how to get there</h3><blockquote>“Compare driving to Florence with driving to a station and taking the train.”</blockquote></div><p>Compare routes and durations from Google, where available. Add the chosen route to the day, including each leg and its travel time.</p></article>
          <article><div><h3>Change the plan</h3><blockquote>“Move the museum to Thursday morning. Leave Wednesday afternoon free.”</blockquote></div><p>Read the itinerary, move activities between days, change their times or return them to the map for later. Add stays, flights and rental cars from the details you provide.</p></article>
          <article><div><h3>Keep the budget up to date</h3><blockquote>“The villa is $3,600 for the week. Update the budget and show the cost per person.”</blockquote></div><p>Set estimates, replace them with known costs and record what’s paid. Read the total and per-person budget in your home currency.</p></article>
          <article><div><h3>Record what’s booked</h3><blockquote>“The museum tickets are booked. Save this confirmation number.”</blockquote></div><p>Mark the activity booked and save its confirmation, price and notes. Your AI can read the trip to see what’s still unbooked.</p></article>
          <article><div><h3>Save booking deadlines</h3><blockquote>“Add the ticket-release date and time from these booking instructions.”</blockquote></div><p>Save the deadline in the seller’s time zone and show it in yours. Link it to an activity so it’s marked complete when that activity is booked.</p></article>
        </div>
        <p className="roam-capability-note">You make the reservations. Your AI records them in Roam.</p>
      </section>

      <section className="roam-journey roam-section" id="journey" aria-labelledby="journey-title">
        <div className="roam-section-heading"><div><p className="roam-eyebrow">The trip in Roam</p><h2 id="journey-title">Here’s the itinerary.</h2></div><p>Your AI saves its changes here: places, travel times, bookings and notes, organized by day. Open a card to see the details.</p></div>
        <div className="roam-demo-bar"><div role="group" aria-label="Sample journey view"><button aria-pressed={view === 'week'} onClick={() => { setView('week'); funnelEvent(FUNNEL.landingDemo); }}>Day-by-day plan</button><button aria-pressed={view === 'day'} onClick={() => { setView('day'); funnelEvent(FUNNEL.landingDemo); }}>On the trip</button></div><a href={`/demo?view=${view}`} target="_blank" rel="noreferrer" onClick={() => funnelEvent(FUNNEL.landingDemo)}>Open sample journey</a></div>
        <div className={`roam-demo-surface ${view === 'day' ? 'roam-demo-mobile' : ''}`}><iframe key={view} src={`/demo?view=${view}`} title="Interactive Roam sample journey" loading="lazy" /></div>
        <p className="roam-demo-caption">Explore the actual Roam interface. Sample data; changes stay inside the demo. No account needed.</p>
        <div className="roam-details">
          <article><h3>When to leave.</h3><p>See your departure times and travel legs alongside the day’s activities.</p></article>
          <article><h3>Booking details, at hand.</h3><p>Open a stop for its confirmation number and practical notes. See what’s booked and what still needs booking.</p></article>
          <article><h3>Share it with the group.</h3><p>Send one link. Guests open the trip without an account or connector. They’re always free.</p></article>
        </div>
      </section>
      <section className="roam-model-choice roam-section" aria-labelledby="model-title">
        <h2 id="model-title">Use the AI you prefer.</h2>
        <p>Roam connects to any AI assistant that supports its MCP connector. You choose the assistant and model; Roam provides the trip data and planning tools.</p>
        <p>As those models get better at reasoning and planning, they can put those tools to better use. Your itinerary stays in Roam, where a connected assistant can read it and continue working on it.</p>
      </section>
      <section className="roam-pricing roam-section" id="pricing" aria-labelledby="pricing-title">
        <div><p className="roam-eyebrow">The organizer pays. Guests are always free.</p><h2 id="pricing-title">Pay per trip or per year.</h2><p>Only the organizer pays.</p></div>
        <div className="roam-prices"><article><h3>One trip</h3><p className="roam-price">$29.95<span>per trip</span></p><p>One journey, with your group.</p></article><article><h3>A year of Roam</h3><p className="roam-price">~$70<span>per year · working price</span></p><p>Annual price to be confirmed.</p></article><a className="roam-primary" href="#connect">Connect Roam</a></div>
      </section>
      <section className="roam-neutral roam-section"><h2>No booking commissions. Ever.</h2><p>Book wherever you like. Roam takes no cut from hotels, flights or activities, so there’s no commission influencing what appears in your trip.</p><a href="#connect" className="roam-primary">Add Roam to your AI</a></section>
    </main>
    <footer className="roam-footer"><span className="roam-wordmark">roam</span><span>The trip layer for your AI.</span><div><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></footer>
    <dialog ref={auth} className="roam-auth" aria-labelledby="auth-title" onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) auth.current?.close(); } }}>
      <button className="roam-auth-close" aria-label="Close sign-in" onClick={() => auth.current?.close()}>Close</button>
      {signInFailed && <p role="alert" className="px-8 pt-4 text-sm">Sign-in didn’t finish. Please try again.</p>}
      <JourneySignIn />
    </dialog>
  </div>;
}

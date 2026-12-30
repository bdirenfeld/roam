import Link from "next/link";
import LegalPage from "@/components/ui/LegalPage";

export const metadata = { title: "Privacy · Roam" };

// Plain words, no legalese. Every sentence is true of the code as built.
// Brennan reads and signs off the wording (scale audit, Sept 2026).

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="27 December 2026">
      <p>Roam is a travel planner. This page says what it keeps about you, why, and how to take it back.</p>

      <h2>What Roam keeps</h2>
      <ul>
        <li><b>Your sign-in.</b> Your name, email address and profile picture from Google, or your email address if you sign in by email. Nothing else from your Google account.</li>
        <li><b>Your journeys.</b> Destinations, dates, the places you save, the days you plan, notes, budgets, travellers&rsquo; names and ages, and the entry requirements Roam looks up for you.</li>
        <li><b>Where you live.</b> Your home city, home country, home airport, passport country and home address, if you add them. Used for flights, the drive to the airport, holidays, currency and entry rules, and to send you messages that fit.</li>
        <li><b>Files you attach.</b> Booking confirmations and tickets you upload, stored privately and shown only to you and the people you share the journey with.</li>
        <li><b>Ideas you save.</b> Links you send to Roam from other apps.</li>
        <li><b>How you use the app.</b> Microsoft Clarity records how people move through it (taps, scrolling, which screens) so problems can be found and fixed. What you type is hidden from these recordings. Roam also keeps when you visit, how long for, and which kinds of screen you open (the map, a day, the budget), for up to twelve months.</li>
        <li><b>Who can see it.</b> Access to your data is limited to what is needed to run and support Roam. Uploaded files are not opened.</li>
        <li><b>Messages from us.</b> Roam may message you about your journeys, inside Roam, by email or through an AI you connected. Reply stop to an email and the emails end.</li>
        <li><b>What you write to us.</b> Messages and pictures you send from Help, and what comes with them: the screen you were on, your device and language, Roam&rsquo;s version, whether you own or were invited to the journey, whether you have paid, any error Roam had just logged, and a code that finds the recording of that visit. Used to answer you and fix Roam. Messages are handled through Featurebase, a support service, which is given your name, email and Roam account id so your answer reaches you.</li>
        <li><b>How you found Roam.</b> The link, website or journey invite that brought you here, kept as a short name such as &ldquo;Instagram&rdquo; when you ask to create an account.</li>
        <li><b>Usage counts.</b> The days you open Roam and the last time each day, and how many times a day you use the features that call outside services, so no one can run up the bill.</li>
      </ul>

      <h2>Who else sees it</h2>
      <ul>
        <li><b>People you invite.</b> A guest sees the journey you shared: its days, places, notes and attachments. They cannot see your other journeys.</li>
        <li><b>Services Roam uses to work.</b> Google (place search and photos), Mapbox (maps), Anthropic (the assistant, price lookups and entry-rule lookups), Unsplash (cover photos), Resend (invite emails), Stripe (payments), Supabase (the database), Vercel (hosting) and Microsoft Clarity (recordings of how the app is used). Each receives only what it needs for that job. Roam does not sell or share your data for advertising.</li>
      </ul>

      <h2>Where it lives</h2>
      <p>The database is in Canada (Montréal). Hosting and the services above run in the United States and Europe.</p>

      <h2>Taking it back</h2>
      <ul>
        <li><b>Delete your account.</b> Profile → Delete account removes every journey, place, note, file, idea and message to us, and your sign-in, immediately and for good. Journeys you were invited to are untouched; only your membership goes.</li>
        <li><b>Leave a journey.</b> Ask the person who invited you to revoke the link, or delete your account.</li>
        <li><b>Questions.</b> Email <a href="mailto:admin@planwithroam.com">admin@planwithroam.com</a>.</li>
      </ul>

      <h2>Cookies</h2>
      <p>One cookie keeps you signed in. If a link or website brought you here, one cookie remembers which for 30 days. Microsoft Clarity sets cookies so a visit can be followed from screen to screen. There are no advertising cookies.</p>

      <p className="mt-8"><Link href="/terms">Terms of use</Link> · <Link href="/">Home</Link></p>
    </LegalPage>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, Clock3, Globe, Heart, MessageSquareText, MonitorSmartphone, Play, Star } from 'lucide-react';
import { BackToTopButton } from '../components/BackToTopButton';
import { FeedbackPanel } from '../components/FeedbackPanel';
import { InfoHero } from './InfoHero';

const actions = [
  { label: 'Browse', Icon: Globe, local: 'Your browser saves your theme and layout so the site looks familiar next time.', service: 'You can browse without giving us your name or email. Cloudflare helps us measure traffic and block spam.' },
  { label: 'Rate', Icon: Star, local: 'A cookie saves a random voter ID for up to a year so you can change or undo your rating.', service: 'We save your score with the listing and that ID. Other readers see the combined results.' },
  { label: 'Report', Icon: MessageSquareText, local: 'Your browser includes details like screen size and language with your report.', service: 'We save the report and device details to investigate the issue, and your IP address to help prevent spam. Our team may receive a summary on Telegram.' },
  { label: 'Donate', Icon: Heart, local: 'The service you choose processes your payment under its own privacy policy.', service: 'Our supporter list may show your display name, donation date and amount. If you claim a reward, we use your receipt to confirm the donation.' },
];

const topics = [
  { id: 'browsing', Icon: Globe, heading: 'Browsing Miyomi', content: <>
    <p>When you open a page, Cloudflare receives your IP address, the page address and details about your browser to deliver the site. We use Cloudflare’s traffic and security reports to see which pages people visit and spot abuse. We also count article views.</p>
    <p>We store IP addresses to limit repeated requests. Some forms also use Cloudflare Turnstile to check for automated activity. <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s privacy policy</a> explains how it handles data.</p>
  </> },
  { id: 'storage', Icon: MonitorSmartphone, heading: 'Cookies and browser storage', content: <>
    <p>Your browser saves your theme, layout, guide category and which notices you’ve closed. It may also keep a browser ID, copies of listings and past likes. While a tab is open, your browser can remember where you stopped scrolling and which articles you’ve already opened.</p>
    <p>A cookie is a small piece of data saved in your browser. Opening a page with ratings can set one before you vote. Admins also use cookies to sign in. Clearing Miyomi’s site data resets local preferences and can remove your ability to edit an earlier rating. It doesn’t erase records we already received.</p>
  </> },
  { id: 'discussion', Icon: MessageSquareText, heading: 'Comments on apps and extensions', content: <>
    <p>You can read without signing in. To participate, choose a sign-in provider. We use a protected version of your account ID to recognize you. We don’t save your provider password, access token or email. Your comments appear publicly under a Miyomi reader alias. Each provider account has its own alias.</p>
    <p>We use a sign-in cookie for up to ten minutes and a reader session cookie for up to seven days. This tab can keep an unfinished comment while you sign in. We keep your posts, helpful votes and reports to run the discussion and moderate abuse. Moderators can hide posts and admins can restrict accounts. Deleting a comment removes its text but leaves other readers’ replies.</p>
  </> },
  { id: 'ratings', Icon: Star, heading: 'Ratings and likes', content: <>
    <p>The rating cookie contains a random ID and lasts up to one year. We save the ID, listing and score so you can change or remove your vote in the same browser. Other visitors see rating totals. If you block cookies, voting won’t work.</p>
    <p>We keep earlier likes separate from star ratings. Older likes may include a browser ID and device information. Browsing the directory no longer checks for past likes.</p>
  </> },
  { id: 'submissions', Icon: MessageSquareText, heading: 'Submissions and reports', content: <>
    <p>We save suggestions, edits, reports and feedback in our database (Cloudflare D1) so the team can review them. This includes what you send, the page or listing involved and any name or contact details you provide. Approved content and contributor names can appear publicly.</p>
    <p>A report can also include your IP address, browser identifier, operating system, screen size, language and time zone. The browser ID can be based on your screen, language, time zone, hardware and how your browser draws a test image. These details help us investigate problems and limit abuse.</p>
    <p>Our team may receive Telegram notifications with parts of your submission, including a message, name or contact details. Leave out passwords, payment details and sensitive documents.</p>
  </> },
  { id: 'support', Icon: Heart, heading: 'Donations and rewards', content: <>
    <p>Your payment provider handles your donation under its own privacy policy. Miyomi’s supporter list can show a name or alias, donation count, date and amount. Ask us if you’d like your public entry changed.</p>
    <p>If you claim a reward, we use the receipt you send by Discord or email to match the payment. Keep the amount and method visible and cover unrelated personal details.</p>
  </> },
  { id: 'disclaimer', Icon: Play, heading: 'Videos and external links', content: <>
    <p>Your browser can contact other services such as GitHub or YouTube to load images, including video thumbnails before you press play. These services can receive your IP address and browser information.</p>
    <p>Playing a tutorial loads YouTube’s embedded player. See <a href="https://policies.google.com/privacy">Google’s privacy policy</a>. Other sites and apps you open have their own policies. Read our <Link to="/about#disclaimer">download disclaimer</Link> before installing anything.</p>
  </> },
  { id: 'retention', Icon: Clock3, heading: 'How long we keep data', content: <>
    <p>Our scheduled cleanup removes records used to limit repeated requests after 48 hours, logs of suspected bot activity after 30 days, and admin session and failed sign-in records after 90 days. It also removes rejected submissions and edit suggestions once they’re more than 30 days old.</p>
    <p>Reports, feedback, donation records and published contributions have no fixed deletion date. Clearing your cookies won’t remove them or delete copies in other services. You can ask us to review or remove your information below.</p>
  </> },
];

export function PrivacyPolicyPage() {
  const [feedback, setFeedback] = useState(false);
  const [choice, setChoice] = useState(0);
  const [allOpen, setAllOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();

  useEffect(() => {
    const target = document.getElementById(hash.slice(1));
    if (target instanceof HTMLDetailsElement && list.current?.contains(target)) {
      target.open = true;
      target.scrollIntoView();
    }
  }, [hash]);

  return <div className="mi-info">
    <InfoHero privacy />
    <p className="mi-date">Last updated December 15, 2026</p>
    <section className="mi-guide">
      <h2>What happens when I…</h2>
      <div className="mi-options" role="group" aria-label="Choose an activity">
        {actions.map(({ label, Icon }, index) => <button type="button" key={label} aria-pressed={index === choice}
          aria-controls="mi-answer" onClick={() => setChoice(index)}>
          <Icon size={19} aria-hidden="true" />{label}
        </button>)}
      </div>
      <div id="mi-answer" aria-live="polite" aria-atomic="true">
        <div><strong>{choice === 3 ? 'Payment provider' : 'On your device'}</strong><p>{actions[choice].local}</p></div>
        <div><strong>At Miyomi</strong><p>{actions[choice].service}</p></div>
      </div>
    </section>
    <section>
      <div className="mi-head">
        <h2>Full privacy policy</h2>
        <button type="button" aria-controls="mi-topics" onClick={() => {
          list.current?.querySelectorAll('details').forEach(detail => { detail.open = !allOpen; });
        }}>{allOpen ? 'Collapse all' : 'Expand all'}</button>
      </div>
      <p className="mi-plain">You can browse without an account. We don’t sell your data.</p>
      <div className="mi-panel" id="mi-topics" ref={list}>
        {topics.map(({ id, Icon, heading, content }) => <details key={id} id={id}
          onToggle={() => setAllOpen(!list.current?.querySelector('details:not([open])'))}>
          <summary><Icon size={19} />{heading}<ChevronDown size={16}/></summary>
          <div>{content}</div>
        </details>)}
      </div>
    </section>
    <section className="mi-invite">
      <h2>Questions or removal requests?</h2>
      <p>Tell us which listing or submission you mean and what you’d like to see, correct or remove. Include a way to reach you if you want a reply. Feedback may be forwarded to our team through Telegram, so keep sensitive details out of your message.</p>
      <div><button type="button" onClick={() => setFeedback(true)}>Contact the team <ArrowUpRight size={17}/></button></div>
      <p>If feedback is unavailable, ask a moderator for a private conversation on <a href="https://discord.gg/hfYtH9hrRm">Discord</a>.</p>
    </section>
    {feedback && <FeedbackPanel page="privacy-policy" onClose={() => setFeedback(false)} />}
    <BackToTopButton />
  </div>;
}

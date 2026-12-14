import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Github, Heart, Puzzle, Smartphone, Youtube } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { FeedbackPanel } from '../components/FeedbackPanel';
import { BackToTopButton } from '../components/BackToTopButton';
import { DiscordIcon } from '../components/DiscordIcon';
import { TelegramIcon } from '../components/TelegramIcon';
import { countsApi } from '@/services/api';
import { useDataCache } from '../hooks/useDataCache';
import { InfoHero } from './InfoHero';

const directory = [
  { id: 'apps', to: '/software', name: 'Apps', detail: 'Pick a reader or player.', Icon: Smartphone },
  { id: 'extensions', to: '/extensions', name: 'Extensions', detail: 'See what works with your app.', Icon: Puzzle },
  { id: 'guides', to: '/guides', name: 'Guides', detail: 'Get set up or fix a problem.', Icon: BookOpen },
] as const;

const people = [
  { name: 'Tas33n', handle: 'tas33n', job: 'Maintainer. Builds and improves the site.' },
  { name: 'Mikkiko', handle: 'mikkiio', job: 'Maintainer and manager. Oversees site updates and leads the community.' },
  { name: 'Saf', handle: null, job: 'Miyomi admin. Reviews submissions and keeps listings accurate.' },
];

const github = 'https://github.com/miyomiorg/Miyomi';

export function AboutPage() {
  const [feedback, setFeedback] = useState(false);
  const { hash } = useLocation();
  const { data: counts } = useDataCache('home_counts', () => countsApi.get(), { ttl: 5 * 60_000 });
  useEffect(() => {
    if (hash === '#disclaimer') document.getElementById('disclaimer')?.scrollIntoView();
  }, [hash]);

  return <div className="mi-info">
    <InfoHero />
    <div className="mi-opening">
      <h2>One more chapter<span>.</span></h2>
      <p>We’re a group of fans who keep track of the apps people use to read manga, manhwa and light novels or watch anime. Miyomi is our free directory of what works, where to get it and how to set it up.</p>
    </div>

    <section>
      <h2>Inside the directory</h2>
      <div className="mi-dir">
        {directory.map(({ id, name, to, detail, Icon }) => <Link key={id} to={to} title={detail}>
          <Icon aria-hidden="true" size={32} strokeWidth={2.2} />
          {counts?.[id] != null && <strong>{counts[id].toLocaleString('en-US')}</strong>}
          <span>{name}</span>
          <ArrowUpRight aria-hidden="true" size={16}/>
        </Link>)}
      </div>
    </section>

    <section>
      <h2>Meet the crew</h2>
      <p>Readers tell us when a link breaks or a project moves. We check the details, update the listing and link back to the people who built it.</p>
      <div className="mi-people">{people.map(({ name, job, handle }) =>
        <div key={name}>
          <span aria-hidden="true">{name[0]}</span>
          <div>{handle ? <a href={'https://github.com/' + handle}>{name} <ArrowUpRight size={14}/></a> : <strong>{name}</strong>}
            <p>{job}</p></div>
        </div>)}</div>
    </section>

    <section className="mi-invite">
      <h2>Know something we missed?</h2>
      <p>Suggest a new listing, flag an outdated one or help cover the cost of keeping Miyomi online.</p>
      <div><Link to="/contribute">Contribute <ArrowRight size={16}/></Link>
        <Link to="/donate"><Heart size={16}/> Support us</Link></div>
    </section>

    <section>
      <h2>Join the conversation</h2>
      <div className="mi-social">
        <a href="https://discord.gg/hfYtH9hrRm"><DiscordIcon className="size-5"/> Discord</a>
        <a href="https://www.youtube.com/@iitachiyomi"><Youtube size={20}/> YouTube</a>
        <a href="https://t.me/iitachiyomi"><TelegramIcon className="size-5"/> Telegram</a>
        <a href={github}><Github size={19}/> GitHub</a>
      </div>
    </section>

    <section id="disclaimer">
      <h2>Before you download</h2>
      <p>Miyomi is independent of the developers we list. We link to their software and provide the directory as is. We can’t guarantee that a download is safe, available or compatible with your device. Check the source and permissions before installing.</p>
      <p>Spotted a problem? <button onClick={() => setFeedback(true)}>Send feedback</button> or <a href={github + '/issues/new'}>open a public issue</a>. For personal information, see our <Link to="/privacy-policy">Privacy Policy</Link>.</p>
      <p className="border-t border-[var(--divider)] pt-5 text-sm">Other directories we use include <a href="https://everythingmoe.com/">EverythingMoe</a>, <a href="https://wotaku.wiki/">Wotaku</a> and <a href="https://theindex.moe/">TheIndex</a>.</p>
    </section>
    {feedback && <FeedbackPanel page="about" onClose={() => setFeedback(false)} />}
    <BackToTopButton />
  </div>;
}

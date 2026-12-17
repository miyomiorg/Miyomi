import './InfoPages.css';

export function InfoHero({ privacy = false }: { privacy?: boolean }) {
  if (!privacy) return <header className="mi-about-heading">
    <h1>About <span>Miyomi</span></h1>
  </header>;

  return <header className="mi-hero mi-policy">
    <img src="/miyomi-privacy-cover.webp" alt="" width="1400" height="700" />
    <h1>Privacy <em>Policy</em></h1>
  </header>;
}

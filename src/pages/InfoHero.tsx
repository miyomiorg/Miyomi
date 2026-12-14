import './InfoPages.css';

export function InfoHero({ privacy = false }: { privacy?: boolean }) {
  return <header className={privacy ? 'mi-hero mi-policy' : 'mi-hero'}>
    <img src={privacy ? '/miyomi-privacy-cover.webp' : '/miyomi-about-cover.webp'} alt="" width="1400" height="700" />
    <h1>{privacy ? <>Privacy <em>Policy</em></> : <>About <em>Miyomi</em></>}</h1>
  </header>;
}

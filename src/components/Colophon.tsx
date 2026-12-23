import { assetUrl } from '../utils';

const PARTNERS = [
  {
    href: 'https://www.musikwissenschaft.uni-wuerzburg.de/',
    slug: 'wuerzburg',
    logo: 'logos/uni-wuerzburg.svg',
    label: 'Institut für Musikforschung, Julius-Maximilians-Universität Würzburg',
  },
  {
    href: 'https://www.caidas.uni-wuerzburg.de/',
    logo: 'logos/caidas.png',
    label: 'CAIDAS – Center for Artificial Intelligence and Data Science',
  },
  {
    href: 'https://www.uni-wuerzburg.de/zpd/',
    logo: 'logos/zpd.png',
    label: 'ZPD – Zentrum für Philologie und Digitalität',
  },
  {
    href: 'https://www.simpk.de/',
    slug: 'simpk',
    logo: 'logos/simpk.svg',
    label: 'Staatliches Institut für Musikforschung Preußischer Kulturbesitz',
  },
];

export function Colophon() {
  return (
    <footer className="colophon">
      <section className="colophon-partners" aria-label="Institutional collaboration">
        <div className="partner-grid">
          {PARTNERS.map((partner) => (
            <a
              key={partner.href}
              className="partner"
              href={partner.href}
              target="_blank"
              rel="noreferrer"
              aria-label={partner.label}
              title={partner.label}
            >
              <span className="partner-logo-box">
                <img
                  className={`partner-logo partner-logo-${partner.slug ?? ''}`}
                  src={assetUrl(partner.logo)}
                  alt=""
                  aria-hidden="true"
                />
              </span>
            </a>
          ))}
        </div>
      </section>
    </footer>
  );
}

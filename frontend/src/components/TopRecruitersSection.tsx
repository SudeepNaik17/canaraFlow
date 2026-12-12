import React, { useState } from 'react';

export interface RecruiterLogoItem {
  name: string;
  logoPath: string;
}

export const RECRUITER_ROWS: {
  id: string;
  direction: 'rtl' | 'ltr';
  items: RecruiterLogoItem[];
}[] = [
  {
    id: 'row-1',
    direction: 'rtl',
    items: [
      { name: 'IBM', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/5/51/IBM_logo.svg' },
      { name: 'HP', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/a/ad/HP_logo_2012.svg' },
      { name: 'EOX Vantage', logoPath: 'https://www.google.com/s2/favicons?domain=eoxvantage.com&sz=128' },
      { name: 'Citrix', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/0/07/Citrix_Systems_logo.svg' },
      { name: 'Capgemini', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/9/9d/Capgemini_201x_logo.svg' },
      { name: 'Bosch', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/1/16/Bosch-logo.svg' },
      { name: '[24]7.ai', logoPath: 'https://www.google.com/s2/favicons?domain=247.ai&sz=128' },
      { name: 'Maveric Systems', logoPath: 'https://www.google.com/s2/favicons?domain=maveric-systems.com&sz=128' },
    ],
  },
  {
    id: 'row-2',
    direction: 'ltr',
    items: [
      { name: 'Winman Software', logoPath: 'https://www.google.com/s2/favicons?domain=winmansoftware.com&sz=128' },
      { name: 'Xoriant', logoPath: 'https://www.google.com/s2/favicons?domain=xoriant.com&sz=128' },
      { name: 'Wipro', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/a/a0/Wipro_Primary_Logo_Color_RGB.svg' },
      { name: 'Karmick Solutions', logoPath: 'https://www.google.com/s2/favicons?domain=karmicksolutions.com&sz=128' },
      { name: 'L&T Infotech (LTIMindtree)', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/L%26T_Infotech_logo.jpg' },
      { name: 'Semnox', logoPath: 'https://www.google.com/s2/favicons?domain=semnox.com&sz=128' },
      { name: 'Infosys', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/9/95/Infosys_logo.svg' },
      { name: 'Saankhya Labs', logoPath: 'https://www.google.com/s2/favicons?domain=saankhyalabs.com&sz=128' },
    ],
  },
  {
    id: 'row-3',
    direction: 'rtl',
    items: [
      { name: 'Barracuda', logoPath: 'https://www.google.com/s2/favicons?domain=barracuda.com&sz=128' },
      { name: 'CodeCraft Technologies', logoPath: 'https://www.google.com/s2/favicons?domain=codecrafttech.com&sz=128' },
      { name: 'ITC Limited', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/f/ff/ITC_Limited_Logo.svg' },
      { name: 'MicroGenesis', logoPath: 'https://www.google.com/s2/favicons?domain=mgenindia.com&sz=128' },
      { name: 'Oracle Cerner', logoPath: 'https://upload.wikimedia.org/wikipedia/commons/5/50/Oracle_logo.svg' },
    ],
  },
];

function RecruiterCard({ item }: { item: RecruiterLogoItem }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      title={item.name}
      className="shrink-0 h-20 w-44 sm:w-52 rounded-xl bg-white px-5 py-3 flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] transition-transform duration-300 ease-out hover:scale-105 select-none"
    >
      {!imgError ? (
        <img
          src={item.logoPath}
          alt={item.name}
          loading="lazy"
          onError={() => setImgError(true)}
          className="max-h-[44px] max-w-[120px] object-contain"
        />
      ) : (
        <span className="text-xs sm:text-sm font-bold text-slate-900 text-center leading-tight">
          {item.name}
        </span>
      )}
    </div>
  );
}

export function TopRecruitersSection() {
  return (
    <section
      id="top-recruiters"
      className="relative z-10 bg-[#0A0A0A] py-20 sm:py-24 border-t border-white/10 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mb-12 text-center">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Top Recruiters
        </h2>
      </div>

      <div className="relative space-y-5">
        {/* Left & Right Edge Gradient Fade Masks */}
        <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-16 sm:w-32 bg-gradient-to-r from-[#0A0A0A] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-16 sm:w-32 bg-gradient-to-l from-[#0A0A0A] to-transparent" />

        {RECRUITER_ROWS.map((row) => {
          const trackClass =
            row.direction === 'rtl'
              ? 'recruiter-marquee-track-rtl'
              : 'recruiter-marquee-track-ltr';
          const duplicatedItems = [...row.items, ...row.items];

          return (
            <div key={row.id} className="recruiter-marquee-row overflow-hidden py-1.5">
              <div className={`flex w-max gap-5 ${trackClass}`}>
                {duplicatedItems.map((item, idx) => (
                  <RecruiterCard key={`${row.id}-${item.name}-${idx}`} item={item} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

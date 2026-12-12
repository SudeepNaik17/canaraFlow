import React, { useEffect, useState } from 'react';
import { Award } from 'lucide-react';

interface HighlightSlide {
  id: string;
  stat: string;
  label: string;
  recruiter: string;
  accent: string;
}

const HIGHLIGHT_SLIDES: HighlightSlide[] = [
  {
    id: 'amazon',
    stat: '23 LPA',
    label: 'Highest Package',
    recruiter: 'Top Recruiter: Amazon',
    accent: '#D4AF37',
  },
  {
    id: 'microsoft',
    stat: '21 LPA',
    label: 'Highest Package',
    recruiter: 'Top Recruiter: Microsoft',
    accent: '#A78BFA',
  },
  {
    id: 'bosch',
    stat: '19.5 LPA',
    label: 'Highest Package',
    recruiter: 'Top Recruiter: Bosch',
    accent: '#38BDF8',
  },
];

function LaurelWreathBadge({
  stat,
  accent,
}: {
  stat: string;
  accent: string;
}) {
  return (
    <div className="relative flex items-center justify-center w-52 h-44 mx-auto select-none">
      {/* Subtle ambient glow behind wreath */}
      <div
        className="absolute inset-6 rounded-full blur-2xl opacity-30 transition-colors duration-500"
        style={{ backgroundColor: accent }}
      />

      {/* Left & Right Laurel Wreath SVG */}
      <svg
        viewBox="0 0 220 170"
        fill="none"
        aria-hidden="true"
        className="w-full h-full relative z-10"
      >
        {/* Left branch */}
        <path
          d="M 88 148 C 46 134, 24 96, 32 52 C 36 32, 48 18, 60 12"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
        {[
          'M 72 138 Q 52 136 48 122 Q 66 124 72 138 Z',
          'M 54 122 Q 34 116 34 100 Q 52 106 54 122 Z',
          'M 42 100 Q 22 90 26 74 Q 42 82 42 100 Z',
          'M 36 76 Q 20 62 28 46 Q 42 58 36 76 Z',
          'M 40 50 Q 28 34 40 20 Q 50 34 40 50 Z',
          'M 54 28 Q 48 12 64 6 Q 66 20 54 28 Z',
        ].map((d, i) => (
          <path key={`l-${i}`} d={d} fill={accent} fillOpacity="0.85" />
        ))}

        {/* Right branch */}
        <path
          d="M 132 148 C 174 134, 196 96, 188 52 C 184 32, 172 18, 160 12"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
        {[
          'M 148 138 Q 168 136 172 122 Q 154 124 148 138 Z',
          'M 166 122 Q 186 116 186 100 Q 168 106 166 122 Z',
          'M 178 100 Q 198 90 194 74 Q 178 82 178 100 Z',
          'M 184 76 Q 200 62 192 46 Q 178 58 184 76 Z',
          'M 180 50 Q 192 34 180 20 Q 170 34 180 50 Z',
          'M 166 28 Q 172 12 156 6 Q 154 20 166 28 Z',
        ].map((d, i) => (
          <path key={`r-${i}`} d={d} fill={accent} fillOpacity="0.85" />
        ))}
      </svg>

      {/* Stat centered inside wreath */}
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pt-1">
        <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          {stat}
        </span>
      </div>
    </div>
  );
}

export function KeyHighlightsSection() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HIGHLIGHT_SLIDES.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, []);

  const currentSlide = HIGHLIGHT_SLIDES[activeIndex];

  return (
    <section
      id="key-highlights"
      className="relative z-10 bg-[#0A0A0A] py-20 sm:py-24 px-4 sm:px-6 border-t border-white/10"
    >
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Key Highlights
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Left Column: 2 Stacked Equal-Height Cards */}
          <div className="flex flex-col gap-6">
            <div className="flex-1 rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-8 flex flex-col justify-between transition-all duration-300 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                5.6 LPA
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-bold text-white">Median Salary</h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Offered to Top 5% of Student Candidates
                </p>
              </div>
            </div>

            <div className="flex-1 rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-8 flex flex-col justify-between transition-all duration-300 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                100%
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-bold text-white">
                  Internship Completion Rate
                </h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  completed at least one internship before graduation
                </p>
              </div>
            </div>
          </div>

          {/* Center Column: Tall Full-Height Interactive Carousel Card */}
          <div className="rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-8 flex flex-col items-center justify-between text-center transition-all duration-300 shadow-[0_8px_32px_rgba(0,0,0,0.3)] min-h-[380px]">
            <div className="w-full flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E5C158]">
                <Award className="w-3.5 h-3.5" />
                <span>Placement Milestone</span>
              </span>
            </div>

            {/* Active Slide Content with Smooth Transition */}
            <div
              key={currentSlide.id}
              className="my-6 flex flex-col items-center justify-center transition-all duration-500"
            >
              <LaurelWreathBadge
                stat={currentSlide.stat}
                accent={currentSlide.accent}
              />

              <h3 className="mt-4 text-xl sm:text-2xl font-bold text-white">
                {currentSlide.label}
              </h3>

              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.07] border border-white/15 text-xs sm:text-sm font-semibold text-white/90">
                <span>{currentSlide.recruiter}</span>
              </div>
            </div>

            {/* Interactive Pagination Dots */}
            <div className="flex items-center justify-center gap-2 pt-2">
              {HIGHLIGHT_SLIDES.map((slide, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Show ${slide.recruiter} slide`}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      isActive
                        ? 'w-7 bg-white'
                        : 'w-2 bg-white/30 hover:bg-white/60'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Right Column: 2 Stacked Equal-Height Cards */}
          <div className="flex flex-col gap-6">
            <div className="flex-1 rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-8 flex flex-col justify-between transition-all duration-300 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                220+
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-bold text-white">
                  Companies Visited on Campus
                </h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Consistently recruiting across all branches of engineering
                </p>
              </div>
            </div>

            <div className="flex-1 rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-8 flex flex-col justify-between transition-all duration-300 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                18%
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-bold text-white">
                  Students Pursuing Higher Studies
                </h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Admitted to premier national and international universities
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HelpCircle,
  Mail,
  MapPin,
  Quote,
  User,
} from 'lucide-react';
import { CampusIntelNavbar } from '../components/CampusIntelNavbar';
import { KeyHighlightsSection } from '../components/KeyHighlightsSection';
import { ScrollScrubHero } from '../components/ScrollScrubHero';
import { TopRecruitersSection } from '../components/TopRecruitersSection';

export function PortalLandingPage() {
  const navigate = useNavigate();
  const [founderImgFailed, setFounderImgFailed] = useState(false);
  const [founderInView, setFounderInView] = useState(false);
  const founderSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = founderSectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          setFounderInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.18 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleGoToLogin = () => {
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#07060E] text-[#F8FAFC] selection:bg-[#7C3AED]/40 selection:text-white">
      <CampusIntelNavbar onOpenLogin={handleGoToLogin} />

      <main>
        {/* 1. Scroll-Scrubbed Video Hero Animation (350vh Track) */}
        <ScrollScrubHero onOpenLogin={handleGoToLogin} />

        {/* Lower Page Wrapper: Founder Section & Footer */}
        <div className="relative overflow-hidden bg-[#0B0E14]">
          <div className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-[#0B0E14] via-[#0F131B] to-[#0B0E14]" />
          <div
            className="pointer-events-none absolute -top-20 left-1/4 z-0 h-[420px] w-[420px] rounded-full blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(212, 175, 55, 0.10) 0%, transparent 70%)' }}
          />
          <div
            className="pointer-events-none absolute bottom-1/4 right-1/5 z-0 h-[460px] w-[460px] rounded-full blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(148, 163, 184, 0.08) 0%, transparent 70%)' }}
          />

          {/* 2. #about — About the Founder & Institutional Legacy */}
          <section
            id="about"
            ref={founderSectionRef}
            className="relative z-10 overflow-hidden py-24 sm:py-28 px-4 sm:px-6"
          >
            <div className="relative max-w-7xl mx-auto space-y-10">
              {/* Founder Spotlight: 2-Column Glass Card (matches navbar frosted glass) */}
              <div className="overflow-hidden rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.25)]">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                  {/* Left Column: Portrait Frame + Name Plate (animates right-to-left) */}
                  <div
                    className="lg:col-span-5 will-change-transform"
                    style={{
                      opacity: founderInView ? 1 : 0,
                      transform: founderInView
                        ? 'translate3d(0, 0, 0) rotate(0deg)'
                        : 'translate3d(90px, 0, 0) rotate(1.5deg)',
                      transition:
                        'transform 1100ms cubic-bezier(0.22, 1, 0.36, 1), opacity 1100ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  >
                    <div className="relative rounded-2xl overflow-hidden bg-[#0D1017] border border-white/15 shadow-xl">
                      <div className="aspect-[4/5] w-full relative overflow-hidden">
                        {!founderImgFailed ? (
                          <img
                            src="https://mangalorediary.in/uploads/_cache/1200/posts/ammembal-subba-rao-pai-1.webp"
                            alt="Sri Ammembala Subba Rao Pai — Founder & Visionary"
                            onError={() => setFounderImgFailed(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-[#0D1017] p-8 text-center">
                            <div className="w-24 h-24 rounded-full bg-white/[0.04] border border-white/15 flex items-center justify-center mb-4">
                              <User className="w-11 h-11 text-[#D4AF37]" />
                            </div>
                            <p className="text-xs uppercase tracking-[0.2em] text-[#D4AF37] font-medium">
                              Founder Portrait
                            </p>
                            <p className="text-[11px] text-[#94A3B8] mt-1">
                              Place portrait at /public/founder.webp
                            </p>
                          </div>
                        )}

                        {/* Subtle bottom gradient for nameplate legibility */}
                        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#090B10] via-[#090B10]/75 to-transparent" />

                        {/* Establishment Year Badge */}
                        <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-[#090B10]/75 backdrop-blur-md border border-[#D4AF37]/30 text-[11px] font-semibold tracking-wider text-[#E5C158]">
                          EST. 2001
                        </div>

                        {/* Name Plate */}
                        <div className="absolute inset-x-4 bottom-4 rounded-xl bg-white/[0.06] backdrop-blur-xl border border-white/10 px-4 py-3">
                          <p className="text-base font-bold text-[#F8FAFC]">
                            Sri Ammembala Subba Rao Pai
                          </p>
                          <p className="text-xs text-[#E5C158] font-medium mt-0.5">
                            Founder &amp; Visionary
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Narrative & Quote Box (staggered left-to-right) */}
                  <div className="lg:col-span-7 space-y-5">
                    <p
                      className="text-xs font-semibold uppercase tracking-[0.24em] text-[#D4AF37] will-change-transform"
                      style={{
                        opacity: founderInView ? 1 : 0,
                        transform: founderInView ? 'translate3d(0, 0, 0)' : 'translate3d(-90px, 0, 0)',
                        transition:
                          'transform 1050ms cubic-bezier(0.22, 1, 0.36, 1) 0ms, opacity 1050ms cubic-bezier(0.22, 1, 0.36, 1) 0ms',
                      }}
                    >
                      OUR FOUNDER &amp; LEGACY
                    </p>

                    <h2
                      className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC] leading-tight will-change-transform"
                      style={{
                        opacity: founderInView ? 1 : 0,
                        transform: founderInView ? 'translate3d(0, 0, 0)' : 'translate3d(-90px, 0, 0)',
                        transition:
                          'transform 1050ms cubic-bezier(0.22, 1, 0.36, 1) 140ms, opacity 1050ms cubic-bezier(0.22, 1, 0.36, 1) 140ms',
                      }}
                    >
                      A Legacy of Vision, Discipline, and Transformative Education
                    </h2>

                    <div
                      className="space-y-4 text-sm sm:text-base text-[#94A3B8] leading-relaxed will-change-transform"
                      style={{
                        opacity: founderInView ? 1 : 0,
                        transform: founderInView ? 'translate3d(0, 0, 0)' : 'translate3d(-90px, 0, 0)',
                        transition:
                          'transform 1050ms cubic-bezier(0.22, 1, 0.36, 1) 280ms, opacity 1050ms cubic-bezier(0.22, 1, 0.36, 1) 280ms',
                      }}
                    >
                      <p>
                        Founded with a steadfast belief that quality technical education should be accessible to every deserving mind, our institution began as a bold commitment to regional upliftment and academic rigor. Through decades of quiet perseverance, our founder transformed a modest campus into a respected center of engineering learning where character and curiosity grow side by side.
                      </p>
                      <p>
                        That enduring ethos continues to guide how we mentor future engineers, researchers, and ethical leaders. By uniting disciplined scholarship with forward-looking institutional stewardship, every generation of students is equipped to solve real-world challenges with competence, humility, and purpose.
                      </p>
                    </div>

                    {/* Glassmorphic Quote Box */}
                    <blockquote
                      className="mt-6 rounded-xl border border-white/10 border-l-2 border-l-[#D4AF37]/60 bg-white/[0.04] backdrop-blur-xl p-5 flex items-start gap-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.2)] will-change-transform"
                      style={{
                        opacity: founderInView ? 1 : 0,
                        transform: founderInView ? 'translate3d(0, 0, 0)' : 'translate3d(-90px, 0, 0)',
                        transition:
                          'transform 1050ms cubic-bezier(0.22, 1, 0.36, 1) 420ms, opacity 1050ms cubic-bezier(0.22, 1, 0.36, 1) 420ms',
                      }}
                    >
                      <Quote className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm sm:text-base italic text-[#F8FAFC] leading-relaxed">
                          &ldquo;True education does more than impart technical skill—it awakens discipline, nurtures integrity, and empowers young minds to build a stronger, more compassionate society.&rdquo;
                        </p>
                        <footer className="mt-2 text-xs font-medium text-[#E5C158]">
                          — Sri Ammembala Subba Rao Pai, Founder &amp; Visionary
                        </footer>
                      </div>
                    </blockquote>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2.25 Key Highlights Bento Grid */}
          <KeyHighlightsSection />

          {/* 2.5 Top Recruiters Infinite Marquee */}
          <TopRecruitersSection />

          {/* 3. #contact — Footer & IT Helpdesk */}
          <footer id="contact" className="relative z-10 border-t border-white/10 bg-white/[0.03] backdrop-blur-xl py-16 px-4 sm:px-6">
            <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-10 text-sm">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D4AF37]" />
                  <span className="font-bold tracking-[0.16em] text-[#F8FAFC]">CANARA ENGINEERING COLLEGE</span>
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed max-w-sm">
                  Managed by the Canara High School Association, Mangaluru, Canara Engineering College (CEC) is dedicated to nurturing technically sound, ethical, and industry-ready engineering graduates since 2001.
                </p>
                <div className="p-3.5 rounded-xl bg-white/[0.04] backdrop-blur-md border border-white/10 text-xs text-white/80 flex items-start gap-2.5">
                  <HelpCircle className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#F8FAFC]">Accreditation &amp; Affiliation:</strong> Approved by AICTE, New Delhi and affiliated to Visvesvaraya Technological University (VTU), Belagavi.
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-xs text-[#94A3B8]">
                <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
                  Campus Office &amp; Contact
                </h3>
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>principal@canaraengineering.in | Mon–Sat, 09:00 – 17:00 IST</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>
                    Canara Engineering College, Benjanapadavu, Bantwal Taluk, Mangaluru, Karnataka 574219
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
                  Quick Links
                </h3>
                <div className="flex flex-col gap-2 text-[#94A3B8]">
                  <button type="button" onClick={() => scrollToSection('home')} className="text-left hover:text-white cursor-pointer">
                    Home
                  </button>
                  <button type="button" onClick={() => scrollToSection('about')} className="text-left hover:text-white cursor-pointer">
                    About
                  </button>
                  <button type="button" onClick={() => scrollToSection('contact')} className="text-left hover:text-white cursor-pointer">
                    Contact
                  </button>
                  <button type="button" onClick={handleGoToLogin} className="text-left text-[#E5C158] hover:text-white font-semibold cursor-pointer">
                    Login ↗
                  </button>
                </div>
              </div>
            </div>

            <div className="max-w-7xl mx-auto mt-12 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-[11px] text-white/55">
              <span>© 2026–27 Canara Engineering College, Mangaluru</span>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/terms" className="hover:text-white transition-colors">Terms &amp; Conditions</Link>
                <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
                <Link to="/refund-policy" className="hover:text-white transition-colors">Refund Policy</Link>
                <Link to="/contact" className="hover:text-white transition-colors">Contact Us</Link>
              </div>
              <span>Canara High School Association Institutional Portal</span>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}

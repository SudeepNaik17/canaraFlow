import React, { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';

interface CampusIntelNavbarProps {
  onOpenLogin: () => void;
}

const NAV_LINKS = [
  { label: 'Home', targetId: 'home' },
  { label: 'About', targetId: 'about' },
  { label: 'Contact', targetId: 'contact' },
];

export function CampusIntelNavbar({ onOpenLogin }: CampusIntelNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const scrollToSection = (targetId: string) => {
    setMobileOpen(false);
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-40 px-4 sm:px-6 pt-3 pointer-events-none">
      <div className="max-w-7xl mx-auto pointer-events-auto rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.25)]">
        <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Mobile Menu Toggle + CANARA PORTAL Brand + Nav Links */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                className="lg:hidden p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('home')}
                className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] backdrop-blur-md border border-white/10 hover:border-[#7C3AED]/60 transition-colors cursor-pointer"
              >
                <span className="relative flex h-3 w-3 items-center justify-center">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7C3AED] opacity-60" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#7C3AED] shadow-[0_0_12px_#7C3AED]" />
                </span>
                <span className="text-xs sm:text-sm font-bold tracking-[0.2em] text-white">
                  CAMPUS FLOW
                </span>
              </button>
            </div>

            <nav className="hidden lg:flex items-center gap-6 text-sm text-white/75">
              {NAV_LINKS.map((item) => (
                <button
                  key={item.targetId}
                  type="button"
                  onClick={() => scrollToSection(item.targetId)}
                  className="hover:text-white transition-colors font-medium cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Right: Login CTA */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#07060E] hover:bg-[#7C3AED] hover:text-white font-semibold text-xs sm:text-sm transition-all shadow-[0_0_20px_rgba(124,58,237,0.35)] cursor-pointer"
            >
              <span>Login</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden px-4 pb-4 pt-2 border-t border-white/10 flex flex-col gap-2 text-sm text-white/80">
            {NAV_LINKS.map((item) => (
              <button
                key={item.targetId}
                type="button"
                onClick={() => scrollToSection(item.targetId)}
                className="text-left py-2 px-3 rounded-lg hover:bg-white/10 hover:text-white transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

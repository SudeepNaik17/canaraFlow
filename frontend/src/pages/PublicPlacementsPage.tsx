import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Briefcase,
  Building2,
  Clock,
  GraduationCap,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { resolveApiUrl } from '../services/api';

interface PublicDrive {
  id: number;
  company_name: string;
  role_title: string;
  category: string;
  stipend: string;
  duration: string;
  location: string;
  tech_stack: string[];
  interview_duration_mins: number;
  min_cgpa: number;
  eligible_branches: string;
  package_lpa: string;
  description: string;
}

interface PublicPlacementData {
  stats: {
    highest_package: string;
    median_package: string;
    companies_visited: string;
    internship_rate: string;
  };
  drives: PublicDrive[];
}

export function PublicPlacementsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<PublicPlacementData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(resolveApiUrl('/api/placements/public'))
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const applyTarget = user?.role === 'student' ? '/student?tab=internships' : '/login';

  return (
    <div className="min-h-screen bg-[#07060E] text-[#F8FAFC] selection:bg-[#7C3AED]/40 selection:text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07060E]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Home</span>
            </Link>
            <div className="h-4 w-px bg-white/15" />
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#A78BFA]" />
              <span className="text-sm font-bold tracking-wider uppercase text-white">
                CampusFlow Placement Portal
              </span>
            </div>
          </div>

          <Link
            to={applyTarget}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#07060E] hover:bg-[#7C3AED] hover:text-white font-semibold text-xs sm:text-sm transition-all"
          >
            <span>{user?.role === 'student' ? 'Open Student Internships' : 'Login to Apply'}</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
        {/* Hero Banner */}
        <div className="rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-8 sm:p-10 shadow-[0_12px_40px_rgba(0,0,0,0.4)]">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#7C3AED]/20 border border-[#7C3AED]/40 text-xs font-semibold text-[#C4B5FD]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI-Powered Qualification &amp; Campus Recruitment Drives</span>
          </div>
          <h1 className="mt-4 text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
            Placement &amp; Internship Portal
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#94A3B8] max-w-3xl leading-relaxed">
            Explore active 2026–27 campus internship and PPO recruitment drives. Eligible students can upload their resume, complete the proctored AI voice + HackerRank-style coding qualification, and earn verified placement scorecards.
          </p>

          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Highest Package', value: data?.stats.highest_package || '23 LPA' },
              { label: 'Median Salary', value: data?.stats.median_package || '5.6 LPA' },
              { label: 'Companies Visited', value: data?.stats.companies_visited || '220+' },
              { label: 'Internship Completion', value: data?.stats.internship_rate || '100%' },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-5"
              >
                <div className="text-2xl sm:text-3xl font-extrabold text-white">{s.value}</div>
                <div className="mt-1 text-xs text-[#94A3B8]">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Active Drives Grid */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-white">Active Campus Internship Drives</h2>
              <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
                Timed AI Voice + DSA Coding assessments tailored to your resume.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-8 text-sm text-white/70">
              Loading active recruitment drives...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(data?.drives || []).map((drive) => (
                <div
                  key={drive.id}
                  className="rounded-3xl bg-white/[0.04] backdrop-blur-xl border border-white/10 hover:border-white/25 p-6 sm:p-7 flex flex-col justify-between space-y-5 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[#7C3AED]/20 border border-[#7C3AED]/40 flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5 text-[#C4B5FD]" />
                        </div>
                        <div>
                          <h3 className="text-lg font-bold text-white">{drive.company_name}</h3>
                          <p className="text-xs text-[#C4B5FD] font-medium">{drive.role_title}</p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-semibold text-emerald-300">
                        {drive.package_lpa}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                      {drive.description}
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {drive.tech_stack.map((tech) => (
                        <span
                          key={tech}
                          className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white/85"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/10 space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs text-[#94A3B8]">
                      <div className="flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-[#E5C158]" />
                        <span>Stipend: <strong className="text-white">{drive.stipend}</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#A78BFA]" />
                        <span>Assessment: <strong className="text-white">{drive.interview_duration_mins} mins</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-sky-400" />
                        <span>{drive.location}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-emerald-400" />
                        <span>CGPA ≥ {drive.min_cgpa} ({drive.eligible_branches})</span>
                      </div>
                    </div>

                    <Link
                      to={applyTarget}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold text-xs sm:text-sm transition-colors"
                    >
                      <span>{user?.role === 'student' ? 'Apply & Start AI Qualification' : 'Login to Apply'}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

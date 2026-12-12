import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, User } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { homePathForRole } from '../components/ProtectedRoute';

export function PortalLoginPage() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(homePathForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!identifier.trim() || password.length < 6) {
      setServerError('Enter a valid User Name and password (min 6 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const loggedIn = await login(identifier.trim(), password);
      navigate(homePathForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 bg-[#050508] overflow-hidden">
      {/* Luminous Flowing Light Ribbons Background */}
      <svg
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-90"
      >
        <defs>
          <linearGradient id="ribbon-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
            <stop offset="45%" stopColor="#818CF8" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.75" />
          </linearGradient>
          <linearGradient id="ribbon-warm" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.7" />
            <stop offset="50%" stopColor="#C084FC" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FB923C" stopOpacity="0.85" />
          </linearGradient>
          <filter id="ribbon-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="22" />
          </filter>
        </defs>
        <g filter="url(#ribbon-blur)">
          <path
            d="M -120 120 C 260 -40, 420 420, 620 430 C 820 440, 960 60, 1320 260"
            fill="none"
            stroke="url(#ribbon-cyan)"
            strokeWidth="58"
            strokeLinecap="round"
          />
          <path
            d="M 180 -80 C 320 260, 480 560, 820 480 C 1060 420, 1140 680, 1320 820"
            fill="none"
            stroke="url(#ribbon-warm)"
            strokeWidth="44"
            strokeLinecap="round"
          />
          <path
            d="M -100 760 C 220 560, 520 620, 680 860"
            fill="none"
            stroke="url(#ribbon-cyan)"
            strokeWidth="50"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M -120 120 C 260 -40, 420 420, 620 430 C 820 440, 960 60, 1320 260"
          fill="none"
          stroke="url(#ribbon-cyan)"
          strokeWidth="6"
          strokeOpacity="0.75"
        />
        <path
          d="M 180 -80 C 320 260, 480 560, 820 480 C 1060 420, 1140 680, 1320 820"
          fill="none"
          stroke="url(#ribbon-warm)"
          strokeWidth="5"
          strokeOpacity="0.7"
        />
      </svg>

      {/* Frosted Glass Card */}
      <div
        className="relative z-10 max-w-[400px] w-full p-10 rounded-3xl border border-white/25 text-white shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
        style={{
          background: 'rgba(255, 255, 255, 0.06)',
          backdropFilter: 'blur(28px)',
        }}
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="text-left">
          <h1 className="text-4xl font-bold tracking-tight text-white">Login</h1>
          <p className="mt-1.5 text-sm font-medium text-white/90">Welcome back</p>
        </div>

        {serverError && (
          <div className="mt-5 p-3 rounded-xl bg-red-500/25 border border-red-400/50 text-xs text-white text-center">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          <div className="relative">
            <input
              type="text"
              required
              autoFocus
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="User Name"
              aria-label="User Name"
              className="w-full pl-4 pr-11 py-3 rounded-xl bg-white/[0.03] border border-white/35 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/75 focus:ring-1 focus:ring-white/35 transition-all"
            />
            <User className="w-4 h-4 text-white/85 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              aria-label="Password"
              className="w-full pl-4 pr-11 py-3 rounded-xl bg-white/[0.03] border border-white/35 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/75 focus:ring-1 focus:ring-white/35 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-white/85 hover:text-white transition-colors cursor-pointer"
            >
              {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center pt-0.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-white/90 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/40 bg-transparent accent-white cursor-pointer"
              />
              <span>Remember me</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 py-3 rounded-xl border border-white/60 bg-white/[0.04] hover:bg-white/[0.14] disabled:opacity-60 text-white font-semibold text-sm transition-all cursor-pointer"
          >
            {submitting ? 'Logging in...' : 'Login'}
          </button>
        </form>
      </div>
    </div>
  );
}

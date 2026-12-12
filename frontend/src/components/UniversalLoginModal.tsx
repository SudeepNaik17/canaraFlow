import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, User, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { homePathForRole } from './ProtectedRoute';

interface UniversalLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function UniversalLoginModal({ isOpen, onClose }: UniversalLoginModalProps) {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
      onClose();
      navigate(homePathForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(5, 5, 8, 0.88)', backdropFilter: 'blur(18px)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="universal-login-title"
    >
      {/* Subtle Luminous Flowing Light Ribbons Behind Modal Card */}
      <svg
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-75"
      >
        <defs>
          <linearGradient id="modal-ribbon-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#818CF8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.7" />
          </linearGradient>
          <filter id="modal-ribbon-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="26" />
          </filter>
        </defs>
        <g filter="url(#modal-ribbon-blur)">
          <path
            d="M -120 120 C 260 -40, 420 420, 620 430 C 820 440, 960 60, 1320 260"
            fill="none"
            stroke="url(#modal-ribbon-cyan)"
            strokeWidth="54"
            strokeLinecap="round"
          />
          <path
            d="M -100 760 C 220 560, 520 620, 680 860"
            fill="none"
            stroke="url(#modal-ribbon-cyan)"
            strokeWidth="44"
            strokeLinecap="round"
          />
        </g>
      </svg>

      <div
        className="relative z-10 max-w-[400px] w-full p-10 rounded-3xl border border-white/25 text-white shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
        style={{
          background: 'rgba(255, 255, 255, 0.06)',
          backdropFilter: 'blur(28px)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute top-5 right-5 p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-left">
          <h2 id="universal-login-title" className="text-4xl font-bold tracking-tight text-white">
            Login
          </h2>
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
              id="modal-identifier"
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
              id="modal-password"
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

import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { homePathForRole } from '../components/ProtectedRoute';

export function PublicLayout() {
  const { user } = useAuth();

  const portalLink = user ? homePathForRole(user.role) : '/login';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-slate-900 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">CampusFlow</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-slate-500 border-l border-slate-200 pl-2">
                Autonomous Institutional Workflow Platform
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <Link to="/" className="hover:text-slate-900">Home</Link>
            <a href="/#about" className="hover:text-slate-900">About</a>
            <a href="/#contact" className="hover:text-slate-900">Contact</a>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <Link to={portalLink} className="btn-primary">
                Open Portal
              </Link>
            ) : (
              <Link to="/login" className="btn-primary">
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div>
            <p className="font-semibold text-white">CampusFlow Institutional Workflow Engine</p>
            <p className="text-slate-400 mt-1">
              Multi-tenant institutional governance, student verification, and compliance automation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/" className="hover:text-white">Home</Link>
            <a href="/#about" className="hover:text-white">About</a>
            <a href="/#contact" className="hover:text-white">Contact</a>
            <Link to="/login" className="hover:text-white">Login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

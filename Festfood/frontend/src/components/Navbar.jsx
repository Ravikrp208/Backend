import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  QrCode,
  LogIn,
  LogOut,
  Home,
  UserPlus,
  SearchCheck,
  Menu,
  X,
} from 'lucide-react';
import { FestPassLogoMark } from './FestPassArtwork';
import { api, clearAuthSession, getStoredUser, isNativeApp } from '../lib/api';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = getStoredUser();
  const nativeApp = isNativeApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await api.logout();
    clearAuthSession();
    setMobileOpen(false);
    navigate('/login');
  };

  const navLinkClass = (active) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
      active
        ? 'bg-[#DDF8EC] text-[#004D32] shadow-xs'
        : 'text-emerald-50/90 hover:bg-white/10 hover:text-white'
    }`;

  const homeDestination = nativeApp
    ? '/scanner'
    : user?.role === 'admin'
    ? '/admin'
    : user?.role === 'scanner'
    ? '/scanner'
    : '/';

  return (
    <header className="no-print sticky top-0 z-40 bg-[#004D32]/95 backdrop-blur-md border-b border-emerald-900/60 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link
          to={homeDestination}
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 group"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00845A] to-emerald-500 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <FestPassLogoMark className="w-5 h-5" />
          </div>
          <div>
            <span className="text-white font-extrabold text-lg tracking-tight block leading-none">
              FestPass
            </span>
            <span className="text-[11px] text-emerald-200/90 font-medium tracking-wide whitespace-nowrap">
              College Fest &amp; Food Pass
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1.5 shrink-0">
          {!nativeApp && (
            <>
              <Link to="/" className={navLinkClass(location.pathname === '/')}>
                <Home className="w-4 h-4" />
                <span>Portal</span>
              </Link>
              <Link
                to="/register"
                className={navLinkClass(location.pathname === '/register')}
              >
                <UserPlus className="w-4 h-4" />
                <span>Register</span>
              </Link>
              <Link
                to="/track"
                className={navLinkClass(location.pathname === '/track')}
              >
                <SearchCheck className="w-4 h-4" />
                <span>Track Pass</span>
              </Link>
              <Link
                to="/admin"
                className={navLinkClass(location.pathname.startsWith('/admin'))}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </Link>
            </>
          )}

          <Link
            to="/scanner"
            className={navLinkClass(location.pathname.startsWith('/scanner'))}
          >
            <QrCode className="w-4 h-4" />
            <span>Scanner</span>
          </Link>

          <div className="h-5 w-[1px] bg-white/15 mx-1" />

          {user ? (
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden xl:block px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] text-emerald-100 font-semibold whitespace-nowrap">
                <span className="font-bold text-white">{user.username}</span>{' '}
                <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-200 ml-1">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap bg-white/10 text-white hover:bg-red-500/80 transition-colors cursor-pointer"
                title={`Signed in as ${user.fullName} (${user.role})`}
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 bg-white text-[#004D32] hover:bg-[#DDF8EC] transition shadow-xs"
            >
              <LogIn className="w-4 h-4" />
              <span>Staff Login</span>
            </Link>
          )}
        </nav>

        {/* Mobile / Tablet Menu Toggle */}
        <div className="flex lg:hidden items-center gap-2">
          <Link
            to="/scanner"
            className={navLinkClass(location.pathname.startsWith('/scanner'))}
            aria-label="Scanner"
          >
            <QrCode className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Dropdown */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-emerald-900/60 bg-[#004129] px-4 py-3 space-y-1.5 animate-fade-up">
          {!nativeApp && (
            <>
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                  location.pathname === '/' ? 'bg-[#DDF8EC] text-[#004D32]' : 'text-emerald-50'
                }`}
              >
                <Home className="w-4 h-4" />
                Portal Home
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                  location.pathname === '/register'
                    ? 'bg-[#DDF8EC] text-[#004D32]'
                    : 'text-emerald-50'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Direct Registration
              </Link>
              <Link
                to="/track"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                  location.pathname === '/track'
                    ? 'bg-[#DDF8EC] text-[#004D32]'
                    : 'text-emerald-50'
                }`}
              >
                <SearchCheck className="w-4 h-4" />
                Track Pass Status
              </Link>
              <Link
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                  location.pathname.startsWith('/admin')
                    ? 'bg-[#DDF8EC] text-[#004D32]'
                    : 'text-emerald-50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Admin Dashboard
              </Link>
            </>
          )}
          <Link
            to="/scanner"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
              location.pathname.startsWith('/scanner')
                ? 'bg-[#DDF8EC] text-[#004D32]'
                : 'text-emerald-50'
            }`}
          >
            <QrCode className="w-4 h-4" />
            Scanner App
          </Link>

          <div className="pt-2 border-t border-white/10">
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-red-600 text-white text-sm font-bold cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out ({user.username})
              </button>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white text-[#004D32] text-sm font-bold"
              >
                <LogIn className="w-4 h-4" />
                Staff Login
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

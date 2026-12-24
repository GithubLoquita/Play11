import React, { useState } from 'react';
import {
  Download,
  Home,
  Radio,
  Trophy,
  Users,
  ClipboardEdit,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { AppUser } from '../hooks/useAuth.ts';

interface LayoutProps {
  currentPath: string;
  navigate: (path: string) => void;
  appUser: AppUser | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_LINKS = [
  { label: 'Live', path: '/live' },
  { label: 'Matches', path: '/matches' },
  { label: 'Tournaments', path: '/tournaments' },
  { label: 'Players', path: '/players' },
  { label: 'Scorer', path: '/scorer' },
];

const MOBILE_TABS = [
  { label: 'Home', path: '/', icon: Home },
  { label: 'Live', path: '/live', icon: Radio },
  { label: 'Tournaments', path: '/tournaments', icon: Trophy },
  { label: 'Teams', path: '/teams', icon: Users },
  { label: 'Scorer', path: '/scorer', icon: ClipboardEdit },
];

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'dark' }> = ({ variant = 'dark' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'dark'
            ? 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
            : 'bg-[#0B192C] text-white hover:bg-[#112240]'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            variant === 'dark'
              ? 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
              : 'bg-[#0B192C] text-white hover:bg-[#112240]'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-lg bg-white p-6 text-[#0B192C] border border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Install PLAY11 on iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Select <strong>Add to Home Screen</strong> for offline match scoring.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[#0B192C] py-2 text-sm font-semibold text-white cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-md bg-[#C2410C] px-3 py-2 text-xs font-semibold text-white"
    >
      <WifiOff className="h-3.5 w-3.5" />
      Offline Mode — Scoring changes will sync when back online
    </div>
  );
};

export const Layout: React.FC<LayoutProps> = ({
  currentPath,
  navigate,
  appUser,
  isAdmin,
  onSignIn,
  onSignOut,
  children,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const isNavActive = (path: string) =>
    currentPath === path || (path !== '/' && currentPath.startsWith(path));

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#0B192C]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-14 bg-[#0B192C] text-white border-b border-[#1E3459]">
        <div className="mx-auto flex h-full max-w-[1240px] items-center justify-between gap-8 px-4 md:px-6">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-display text-2xl font-bold tracking-wider text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] rounded"
          >
            PLAY<span className="text-[#16A34A]">11</span>
          </button>

          {/* Zone 2: 5 crisp single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_LINKS.map((item) => {
              const active = isNavActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-white font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#16A34A]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="relative flex items-center shrink-0">
            {appUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-2 rounded-md border border-[#1E3459] bg-[#112240] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3459] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="max-w-[110px] truncate">{appUser.displayName}</span>
                </button>
                {menuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-48 rounded-md border border-slate-200 bg-white py-1 text-[#0B192C] z-50"
                    onMouseLeave={() => setMenuOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate('/profile');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Profile & Dashboard
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate('/teams');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Teams
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate('/rankings');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Rankings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate('/grounds');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Grounds
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/admin');
                        }}
                        className="block w-full px-4 py-2 text-left text-sm font-semibold text-[#15803D] hover:bg-slate-50 cursor-pointer"
                      >
                        Admin Console
                      </button>
                    )}
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSignOut();
                      }}
                      className="block w-full px-4 py-2 text-left text-sm text-[#C2410C] hover:bg-slate-50 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-8">{children}</main>

      {/* Editorial Footer */}
      <footer className="bg-[#0B192C] text-slate-300 border-t border-[#1E3459] hidden md:block">
        <div className="mx-auto max-w-[1240px] px-6 py-10">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-8">
            <div className="max-w-sm">
              <div className="font-display text-2xl font-bold tracking-wider text-white">
                PLAY<span className="text-[#16A34A]">11</span>
              </div>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                India&apos;s Cricket Community Platform for live ball-by-ball scoring, match centres,
                tournaments, teams, grounds, and verified career statistics.
              </p>
              <div className="mt-4">
                <PWAInstallButton variant="dark" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-10 text-sm">
              <div className="space-y-2.5">
                <h4 className="font-semibold text-white">Cricket</h4>
                <button type="button" onClick={() => navigate('/live')} className="block text-slate-400 hover:text-white cursor-pointer">Live Scores</button>
                <button type="button" onClick={() => navigate('/matches')} className="block text-slate-400 hover:text-white cursor-pointer">All Matches</button>
                <button type="button" onClick={() => navigate('/results')} className="block text-slate-400 hover:text-white cursor-pointer">Results</button>
                <button type="button" onClick={() => navigate('/upcoming')} className="block text-slate-400 hover:text-white cursor-pointer">Upcoming</button>
              </div>
              <div className="space-y-2.5">
                <h4 className="font-semibold text-white">Community</h4>
                <button type="button" onClick={() => navigate('/tournaments')} className="block text-slate-400 hover:text-white cursor-pointer">Tournaments</button>
                <button type="button" onClick={() => navigate('/teams')} className="block text-slate-400 hover:text-white cursor-pointer">Teams</button>
                <button type="button" onClick={() => navigate('/players')} className="block text-slate-400 hover:text-white cursor-pointer">Players</button>
                <button type="button" onClick={() => navigate('/rankings')} className="block text-slate-400 hover:text-white cursor-pointer">Rankings</button>
              </div>
              <div className="space-y-2.5">
                <h4 className="font-semibold text-white">Tools</h4>
                <button type="button" onClick={() => navigate('/scorer')} className="block text-slate-400 hover:text-white cursor-pointer">Live Scorer</button>
                <button type="button" onClick={() => navigate('/grounds')} className="block text-slate-400 hover:text-white cursor-pointer">Grounds</button>
                <button type="button" onClick={() => navigate('/profile')} className="block text-slate-400 hover:text-white cursor-pointer">Dashboard</button>
                {isAdmin && (
                  <button type="button" onClick={() => navigate('/admin')} className="block text-slate-400 hover:text-white cursor-pointer">Admin</button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#1E3459] flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <span>© {new Date().getFullYear()} PLAY11. Digital cricket scoring and statistics across India.</span>
            <a href="/api/v1/docs.json" target="_blank" rel="noreferrer" className="hover:text-white">
              API Specification
            </a>
          </div>
        </div>
      </footer>

      {/* Compact Mobile Bottom Tab Bar (56px = ~7% of mobile height) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 h-14 bg-[#0B192C] border-t border-[#1E3459] grid grid-cols-5 md:hidden">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isNavActive(tab.path);
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-[#16A34A]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
};

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { useTheme } from '@/src/hooks/useTheme';
import { cn } from '@/src/lib/utils';
import { AddChannelModal } from './AddChannelModal';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickAddModal } from './QuickAddModal';
import { ChannelAvatar } from './ui/Primitives';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const {
    channels,
    videos,
    openQuickAdd,
    searchQuery,
    setSearchQuery,
    searchInputRef,
    toasts,
    dismissToast,
  } = useStudio();
  const { toggle: toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const lastKeyRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });
  const navigate = useNavigate();
  const location = useLocation();

  // Close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  // Global keyboard shortcuts: N = new idea, / = search, G then D = dashboard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'n') {
        e.preventDefault();
        openQuickAdd();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 20);
        return;
      }
      if (key === 'd' && lastKeyRef.current.key === 'g' && Date.now() - lastKeyRef.current.time < 900) {
        e.preventDefault();
        navigate('/');
        lastKeyRef.current = { key: '', time: 0 };
        return;
      }
      lastKeyRef.current = { key, time: Date.now() };
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openQuickAdd, navigate, searchInputRef]);

  const searchResults = searchQuery.trim()
    ? videos
        .filter((v) => v.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))
        .slice(0, 6)
    : [];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#101318] border-r border-slate-200 dark:border-slate-800/80">
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
        <Link to="/" className="flex items-center gap-2.5 font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" />
          Channel Studio
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
          className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div className="space-y-0.5">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
              )
            }
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            Dashboard
          </NavLink>
          <NavLink
            to="/calendar"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
              )
            }
          >
            <CalendarDays className="w-4 h-4 shrink-0" />
            Calendar
          </NavLink>
          <NavLink
            to="/competitors"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
              )
            }
          >
            <Users className="w-4 h-4 shrink-0" />
            Competitors
          </NavLink>
        </div>

        <div>
          <div className="flex items-center justify-between px-3 mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Channels ({channels.length})
            </span>
          </div>
          <div className="space-y-0.5">
            {channels.map((ch) => (
              <NavLink
                key={ch.id}
                to={`/channel/${ch.id}`}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                  )
                }
              >
                <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                <span className="truncate flex-1">{ch.name}</span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ch.color }}
                  aria-hidden="true"
                />
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setAddChannelOpen(true)}
              className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Add channel
            </button>
          </div>
        </div>

        <div className="space-y-0.5 pt-2 border-t border-slate-200 dark:border-slate-800/80">
          <NavLink
            to="/stats"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
              )
            }
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            Stats
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
              )
            }
          >
            <Settings className="w-4 h-4 shrink-0" />
            Settings
          </NavLink>
        </div>
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2 shrink-0">
        <PWAInstallButton compact />
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user?.displayName || 'Creator'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Sun className="w-4 h-4 hidden dark:block" />
            <Moon className="w-4 h-4 block dark:hidden" />
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out"
            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      {/* Desktop persistent left sidebar */}
      <aside className="hidden md:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-in drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-68 max-w-[82vw] h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close drawer backdrop"
            className="flex-1 bg-black/45"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#F7F8FA]/90 dark:bg-[#0B0D11]/90 backdrop-blur border-b border-slate-200 dark:border-slate-800/80 px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative max-w-sm w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 160)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search videos… (/)"
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-lg overflow-hidden z-40">
                  {searchResults.map((v) => {
                    const ch = channels.find((c) => c.id === v.channelId);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSearchQuery('');
                          setSearchOpen(false);
                          navigate(`/video/${v.id}`);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800/60"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {v.title}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {ch?.name || 'Channel'} · {v.stage}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openQuickAdd()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Quick Add Idea</span>
            <span className="sm:hidden">Idea</span>
          </button>
        </header>

        {/* Page body */}
        <main className="flex-1 p-4 md:p-6 pb-24 md:pb-8 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#101318]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 px-2"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[11px] font-medium',
              isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            )
          }
        >
          <LayoutDashboard className="w-5 h-5" />
          Home
        </NavLink>
        <NavLink
          to="/calendar"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[11px] font-medium',
              isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            )
          }
        >
          <CalendarDays className="w-5 h-5" />
          Calendar
        </NavLink>
        <button
          type="button"
          onClick={() => openQuickAdd()}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400"
        >
          <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <Plus className="w-4 h-4" />
          </span>
          Add
        </button>
        <NavLink
          to="/stats"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[11px] font-medium',
              isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            )
          }
        >
          <BarChart3 className="w-5 h-5" />
          Stats
        </NavLink>
      </nav>

      {/* Modals & status overlays */}
      <QuickAddModal />
      <AddChannelModal open={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
      <OfflineIndicator />

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                'pointer-events-auto flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium shadow-lg border',
                t.tone === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : t.tone === 'success'
                  ? 'bg-slate-900 text-white border-slate-800 dark:bg-white dark:text-slate-900'
                  : 'bg-white text-slate-900 border-slate-200 dark:bg-[#1A1F28] dark:text-slate-100 dark:border-slate-700'
              )}
            >
              <span>{t.message}</span>
              <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">
                <X className="w-3.5 h-3.5 opacity-70 hover:opacity-100" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

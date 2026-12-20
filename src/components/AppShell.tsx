import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  FolderOpen,
  Handshake,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { useTheme } from '@/src/hooks/useTheme';
import { cn } from '@/src/lib/utils';
import { AddChannelModal } from './AddChannelModal';
import { NotificationBell } from './NotificationBell';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickAddModal } from './QuickAddModal';
import { ChannelAvatar } from './ui/Primitives';

const SIDEBAR_STORAGE_KEY = 'cs_sidebar_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'C').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const lastKeyRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });
  const navigate = useNavigate();
  const location = useLocation();

  const channelMatch =
    matchPath('/channel/:id/*', location.pathname) || matchPath('/channel/:id', location.pathname);
  const activeChannelId = channelMatch?.params.id;
  const activeChannel = useMemo(
    () => (activeChannelId ? channels.find((c) => c.id === activeChannelId) : undefined),
    [channels, activeChannelId]
  );

  // Close transient menus on route change
  useEffect(() => {
    setDrawerOpen(false);
    setSearchOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  // Clear search text when switching between dashboard and a channel (or between channels)
  const prevChannelIdRef = useRef<string | undefined>(activeChannelId);
  useEffect(() => {
    if (prevChannelIdRef.current !== activeChannelId) {
      prevChannelIdRef.current = activeChannelId;
      setSearchQuery('');
      setSearchOpen(false);
    }
  }, [activeChannelId, setSearchQuery]);

  // Reset broken avatar flag if user photo changes
  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  // Close profile menu on outside click or Escape
  useEffect(() => {
    if (!profileOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileOpen]);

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
        openQuickAdd(activeChannelId);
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
  }, [openQuickAdd, activeChannelId, navigate, searchInputRef]);

  function toggleSidebarCollapse() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors (private mode / quota)
      }
      return next;
    });
  }

  function handleSidebarToggle() {
    if (window.matchMedia('(max-width: 767px)').matches) {
      setDrawerOpen((prev) => !prev);
    } else {
      toggleSidebarCollapse();
    }
  }

  // Context-aware search
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const channelSearchResults = useMemo(() => {
    if (activeChannelId || !trimmedQuery) return [];
    return channels
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.handle.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 6);
  }, [activeChannelId, trimmedQuery, channels]);

  const videoSearchResults = useMemo(() => {
    if (!activeChannelId || !trimmedQuery) return [];
    return videos
      .filter(
        (v) =>
          v.channelId === activeChannelId &&
          (v.title.toLowerCase().includes(trimmedQuery) ||
            (v.hook || '').toLowerCase().includes(trimmedQuery))
      )
      .slice(0, 6);
  }, [activeChannelId, trimmedQuery, videos]);

  const searchPlaceholder = activeChannelId ? 'Search videos & ideas…' : 'Search channels…';
  const hasSearchResults = activeChannelId
    ? videoSearchResults.length > 0
    : channelSearchResults.length > 0;

  const channelNavItems = activeChannelId
    ? [
        { to: `/channel/${activeChannelId}/overview`, label: 'Overview', Icon: LayoutDashboard },
        { to: `/channel/${activeChannelId}/ideas`, label: 'Ideas', Icon: Lightbulb },
        { to: `/channel/${activeChannelId}/videos`, label: 'Videos', Icon: VideoIcon },
        { to: `/channel/${activeChannelId}/calendar`, label: 'Calendar', Icon: CalendarDays },
        { to: `/channel/${activeChannelId}/competitors`, label: 'Competitors', Icon: Users },
        { to: `/channel/${activeChannelId}/analytics`, label: 'Analytics', Icon: BarChart3 },
        { to: `/channel/${activeChannelId}/assets`, label: 'Assets', Icon: FolderOpen },
        { to: `/channel/${activeChannelId}/sponsors`, label: 'Sponsors', Icon: Handshake },
        { to: `/channel/${activeChannelId}/settings`, label: 'Settings', Icon: Settings },
      ]
    : [];

  const renderSidebarContent = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-[#101318] border-r border-slate-200 dark:border-slate-800/80">
      {isMobileDrawer && (
        <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" />
            Channel Studio
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav
        className={cn(
          'flex-1 overflow-y-auto py-3 space-y-5',
          isMobileDrawer ? 'px-3' : cn('pt-[76px]', collapsed ? 'px-2' : 'px-3')
        )}
      >
        {activeChannelId ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Link
                to="/"
                title={collapsed ? 'All channels' : undefined}
                className={cn(
                  'flex items-center rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap',
                  collapsed ? 'justify-center h-9 w-9 mx-auto' : 'gap-2 px-3 py-1.5'
                )}
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                {!collapsed && <span>All channels</span>}
              </Link>

              <div
                title={collapsed ? activeChannel?.name || 'Channel' : undefined}
                className={cn(
                  'flex items-center rounded-lg bg-slate-50 dark:bg-slate-800/50',
                  collapsed ? 'justify-center p-1.5 mx-auto w-fit' : 'gap-2.5 px-3 py-2'
                )}
              >
                <ChannelAvatar
                  src={activeChannel?.avatarUrl}
                  name={activeChannel?.name || 'Channel'}
                  color={activeChannel?.color || '#3B82F6'}
                  size="sm"
                />
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activeChannel?.name || 'Channel'}
                    </p>
                    {activeChannel?.handle && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {activeChannel.handle}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-0.5">
              {channelNavItems.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                      collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                      isActive
                        ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                    )
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span>{label}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-0.5">
              <NavLink
                to="/"
                end
                title={collapsed ? 'Home' : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                    isActive
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                  )
                }
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                {!collapsed && <span>Home</span>}
              </NavLink>
              <NavLink
                to="/calendar"
                title={collapsed ? 'Calendar' : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                    isActive
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                  )
                }
              >
                <CalendarDays className="w-4 h-4 shrink-0" />
                {!collapsed && <span>Calendar</span>}
              </NavLink>
              <NavLink
                to="/tasks"
                title={collapsed ? 'Tasks' : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                    isActive
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                  )
                }
              >
                <CheckSquare className="w-4 h-4 shrink-0" />
                {!collapsed && <span>Tasks</span>}
              </NavLink>
              <NavLink
                to="/notifications"
                title={collapsed ? 'Notifications' : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                    isActive
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                  )
                }
              >
                <Bell className="w-4 h-4 shrink-0" />
                {!collapsed && <span>Notifications</span>}
              </NavLink>
            </div>

            <div>
              {!collapsed && (
                <div className="flex items-center justify-between px-3 mb-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Channels
                  </span>
                </div>
              )}
              <div className="space-y-0.5">
                {channels.map((ch) => (
                  <NavLink
                    key={ch.id}
                    to={`/channel/${ch.id}/overview`}
                    title={collapsed ? ch.name : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center rounded-lg text-sm font-medium transition-colors',
                        collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-2.5 px-3 py-2',
                        isActive
                          ? 'bg-slate-100 text-slate-900 dark:bg-slate-800/90 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-100'
                      )
                    }
                  >
                    <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                    {!collapsed && <span className="truncate flex-1">{ch.name}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          </>
        )}
      </nav>

      {!collapsed && (
        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 shrink-0">
          <PWAInstallButton compact />
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex overflow-x-clip bg-[#F7F8FA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      {/* Desktop persistent left sidebar (collapsible) */}
      <aside
        className={cn(
          'hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-200',
          sidebarCollapsed ? 'w-16' : 'w-60'
        )}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {/* Mobile slide-in drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 max-w-[82vw] h-full">{renderSidebarContent(false, true)}</div>
          <button
            type="button"
            aria-label="Close drawer backdrop"
            className="flex-1 bg-black/45"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Floating rounded top bar (centered on xl+, bounded clear of top-right cluster below xl) */}
      <header
        aria-label="Primary navigation bar"
        className="fixed top-3 left-2.5 right-[182px] md:left-3 md:right-[232px] lg:right-[312px] xl:left-1/2 xl:right-auto xl:-translate-x-1/2 xl:w-[min(900px,calc(100vw-640px))] md:max-w-[900px] md:mx-auto z-40 h-12 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-[#13161C]/90 backdrop-blur-md shadow-sm px-2 sm:px-2.5 flex items-center gap-1.5 sm:gap-2"
      >
        <button
          type="button"
          onClick={handleSidebarToggle}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Toggle sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          <Menu className="w-4 h-4 md:hidden" />
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 hidden md:block" />
          ) : (
            <PanelLeftClose className="w-4 h-4 hidden md:block" />
          )}
        </button>

        <Link
          to="/"
          className="flex items-center gap-2 font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 pr-1"
        >
          <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" />
          <span className="hidden sm:inline">Channel Studio</span>
        </Link>

        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full h-8 pl-8 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-[#0B0D11]/80 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {searchOpen && trimmedQuery && hasSearchResults && (
            <div className="absolute left-0 right-0 mt-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-lg overflow-hidden z-50">
              {activeChannelId
                ? videoSearchResults.map((v) => (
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
                        <p className="text-xs text-slate-500 truncate">{v.stage}</p>
                      </div>
                    </button>
                  ))
                : channelSearchResults.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery('');
                        setSearchOpen(false);
                        navigate(`/channel/${ch.id}/overview`);
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center gap-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/60"
                    >
                      <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {ch.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{ch.handle}</p>
                      </div>
                    </button>
                  ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAddChannelOpen(true)}
          aria-label="Add channel"
          title="Add channel"
          className="inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline lg:hidden">Add</span>
          <span className="hidden lg:inline">Add channel</span>
        </button>
      </header>

      {/* Fixed top-right controls (separate from floating bar) */}
      <div className="fixed top-3 right-2.5 md:right-3 z-40 h-12 flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => openQuickAdd(activeChannelId)}
          aria-label="Quick Add Idea"
          title="Quick Add Idea (N)"
          className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 md:px-3 rounded-xl text-xs sm:text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline lg:hidden">Idea</span>
          <span className="hidden lg:inline">Quick Add Idea</span>
        </button>

        <NotificationBell />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          title="Toggle color theme"
          className="h-9 w-9 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-[#13161C]/90 backdrop-blur-md shadow-sm flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          <Sun className="w-4 h-4 hidden dark:block" />
          <Moon className="w-4 h-4 block dark:hidden" />
        </button>

        <div ref={profileRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-label="Open profile menu"
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="h-9 w-9 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-[#13161C] shadow-sm overflow-hidden flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-200 hover:ring-2 hover:ring-blue-500/60 transition"
          >
            {user?.photoURL && !avatarFailed ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{getInitials(user?.displayName, user?.email)}</span>
            )}
          </button>

          {profileOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] shadow-lg overflow-hidden z-50"
            >
              <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {user?.displayName || 'Creator'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user?.email}
                </p>
              </div>
              <div className="p-1.5 space-y-0.5">
                <Link
                  to="/settings"
                  role="menuitem"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Settings className="w-4 h-4 shrink-0 text-slate-500" />
                  Settings
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    void signOut();
                  }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-20 px-4 md:px-6 pb-24 md:pb-8 max-w-[1360px] w-full mx-auto">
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
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={cn(
            'flex flex-col items-center justify-center gap-1 text-[11px] font-medium',
            drawerOpen || activeChannelId
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          )}
        >
          <Menu className="w-5 h-5" />
          Channels
        </button>
        <button
          type="button"
          onClick={() => openQuickAdd(activeChannelId)}
          aria-label="Quick Add Idea"
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400"
        >
          <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
            <Plus className="w-4 h-4" />
          </span>
        </button>
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[11px] font-medium',
              isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            )
          }
        >
          <Settings className="w-5 h-5" />
          Settings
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

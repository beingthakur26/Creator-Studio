import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  CheckSquare,
  FolderOpen,
  Handshake,
  LayoutDashboard,
  Library,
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
import { ErrorBoundary } from './ErrorBoundary';
import { NotificationBell } from './NotificationBell';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickAddModal } from './QuickAddModal';
import { Button, ChannelAvatar, IconButton } from './ui/Primitives';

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
    tasks,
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

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  // Close transient menus on route change
  useEffect(() => {
    setDrawerOpen(false);
    setSearchOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  // Clear search text when switching between workspace and a channel (or between channels)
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

  // Close mobile drawer on Escape and prevent background scrolling
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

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

  // Global search across channels, videos/ideas, and tasks (channel-scoped when inside a channel)
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const channelSearchResults = useMemo(() => {
    if (!trimmedQuery || activeChannelId) return [];
    return channels
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.handle.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 4);
  }, [activeChannelId, trimmedQuery, channels]);

  const videoSearchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return videos
      .filter((v) => {
        if (activeChannelId && v.channelId !== activeChannelId) return false;
        return (
          v.title.toLowerCase().includes(trimmedQuery) ||
          (v.hook || '').toLowerCase().includes(trimmedQuery)
        );
      })
      .slice(0, activeChannelId ? 8 : 5);
  }, [activeChannelId, trimmedQuery, videos]);

  const taskSearchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return tasks
      .filter((t) => {
        if (activeChannelId && t.channelId !== activeChannelId) return false;
        return t.title.toLowerCase().includes(trimmedQuery);
      })
      .slice(0, 4);
  }, [activeChannelId, trimmedQuery, tasks]);

  const searchPlaceholder = activeChannelId
    ? `Search ${activeChannel?.name || 'channel'} videos & tasks…`
    : 'Search channels, videos, tasks…';

  const hasSearchResults =
    channelSearchResults.length > 0 || videoSearchResults.length > 0 || taskSearchResults.length > 0;

  const workspaceNavItems = [
    { to: '/', label: 'Dashboard', Icon: LayoutDashboard, end: true },
    { to: '/tasks', label: 'My Tasks', Icon: CheckSquare, end: false },
    { to: '/calendar', label: 'Global Calendar', Icon: CalendarDays, end: false },
    { to: '/resources', label: 'Resource Library', Icon: Library, end: false },
  ];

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

  const navItemClass = (isActive: boolean, collapsed: boolean) =>
    cn(
      'group relative flex items-center rounded-[var(--cs-radius-button)] text-[13.5px] font-medium transition-[background-color,color] duration-[var(--cs-duration-normal)] ease-[var(--cs-ease)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-focus-ring)]',
      collapsed ? 'justify-center h-9 w-9 mx-auto' : 'gap-2.5 h-9 px-3',
      isActive
        ? 'bg-surface-secondary text-fg'
        : 'text-fg-secondary hover:bg-surface-hover hover:text-fg'
    );

  const renderActiveBar = (isActive: boolean, collapsed: boolean) =>
    isActive ? (
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-2 bottom-2 w-[2.5px] rounded-full bg-accent transition-opacity duration-[var(--cs-duration-fast)]',
          collapsed ? '-left-1.5' : 'left-0'
        )}
      />
    ) : null;

  const renderSidebarContent = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-surface border-r border-line">
      {/* Sidebar brand header (matches topbar height exactly) */}
      <div
        className={cn(
          'h-[var(--cs-topbar-height)] flex items-center border-b border-line-subtle shrink-0',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <Link
          to="/"
          title="Channel Studio"
          className={cn(
            'flex items-center gap-2.5 font-display text-[15px] font-semibold tracking-tight text-fg whitespace-nowrap min-w-0 rounded-[var(--cs-radius-sm)] transition-opacity hover:opacity-90',
            collapsed && 'justify-center'
          )}
        >
          <img
            src="/icon.svg"
            alt=""
            className="w-7 h-7 rounded-[7px] shrink-0 border border-line-subtle"
          />
          {!collapsed && <span className="truncate">Channel Studio</span>}
        </Link>
        {isMobileDrawer && (
          <IconButton
            label="Close navigation"
            variant="ghost"
            size="sm"
            onClick={() => setDrawerOpen(false)}
            icon={<X className="w-4 h-4" aria-hidden="true" />}
          />
        )}
      </div>

      {/* Scrollable navigation */}
      <nav
        aria-label={activeChannelId ? 'Channel navigation' : 'Workspace navigation'}
        className={cn(
          'flex-1 min-h-0 overflow-y-auto py-4 space-y-5',
          collapsed ? 'px-2' : 'px-3'
        )}
      >
        {activeChannelId ? (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <Link
                to="/"
                title={collapsed ? 'All channels' : undefined}
                className={cn(
                  'flex items-center rounded-[var(--cs-radius-button)] text-xs font-medium text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors whitespace-nowrap',
                  collapsed ? 'justify-center h-9 w-9 mx-auto' : 'gap-2 h-8 px-3'
                )}
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {!collapsed && <span>All channels</span>}
              </Link>

              <div
                title={collapsed ? activeChannel?.name || 'Channel' : undefined}
                className={cn(
                  'flex items-center rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle',
                  collapsed ? 'justify-center p-1.5 mx-auto w-fit' : 'gap-2.5 px-3 py-2.5'
                )}
              >
                <ChannelAvatar
                  src={activeChannel?.avatarUrl}
                  name={activeChannel?.name || 'Channel'}
                  color={activeChannel?.color || 'var(--cs-accent)'}
                  size="sm"
                />
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[13.5px] font-semibold text-fg truncate leading-snug">
                        {activeChannel?.name || 'Channel'}
                      </p>
                      {activeChannel?.status && (
                        <span
                          title={`Status: ${activeChannel.status}`}
                          aria-label={`Status: ${activeChannel.status}`}
                          className={cn(
                            'w-2 h-2 rounded-full shrink-0',
                            activeChannel.status === 'active'
                              ? 'bg-success'
                              : activeChannel.status === 'paused'
                              ? 'bg-warning'
                              : 'bg-fg-muted'
                          )}
                        />
                      )}
                    </div>
                    {activeChannel?.handle && (
                      <p className="font-mono text-[11px] text-fg-secondary truncate mt-0.5">
                        {activeChannel.handle}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              {channelNavItems.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) => navItemClass(isActive, collapsed)}
                >
                  {({ isActive }) => (
                    <>
                      {renderActiveBar(isActive, collapsed)}
                      <Icon
                        className={cn(
                          'w-4 h-4 shrink-0 transition-colors duration-[var(--cs-duration-fast)]',
                          isActive ? 'text-accent' : 'text-fg-secondary group-hover:text-fg'
                        )}
                        aria-hidden="true"
                      />
                      {!collapsed && <span>{label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Workspace navigation */}
            <div className="space-y-1">
              {!collapsed && (
                <p className="px-3 mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-muted">
                  Workspace
                </p>
              )}
              {workspaceNavItems.map(({ to, label, Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) => navItemClass(isActive, collapsed)}
                >
                  {({ isActive }) => (
                    <>
                      {renderActiveBar(isActive, collapsed)}
                      <Icon
                        className={cn(
                          'w-4 h-4 shrink-0 transition-colors duration-[var(--cs-duration-fast)]',
                          isActive ? 'text-accent' : 'text-fg-secondary group-hover:text-fg'
                        )}
                        aria-hidden="true"
                      />
                      {!collapsed && <span>{label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>

            <div className="border-t border-line-subtle pt-4">
              {!collapsed && (
                <div className="flex items-center justify-between px-3 mb-2">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-fg-muted">
                    My Channels
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-fg-muted">
                    {channels.length}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                {channels.map((ch) => (
                  <NavLink
                    key={ch.id}
                    to={`/channel/${ch.id}/overview`}
                    title={collapsed ? ch.name : undefined}
                    className={({ isActive }) => navItemClass(isActive, collapsed)}
                  >
                    {({ isActive }) => (
                      <>
                        {renderActiveBar(isActive, collapsed)}
                        <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                        {!collapsed && <span className="truncate flex-1">{ch.name}</span>}
                      </>
                    )}
                  </NavLink>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setAddChannelOpen(true);
                  }}
                  title={collapsed ? 'Add Channel' : undefined}
                  className={cn(
                    'w-full flex items-center rounded-[var(--cs-radius-button)] text-xs font-medium text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors whitespace-nowrap mt-1.5',
                    collapsed ? 'justify-center h-9 w-9 mx-auto' : 'gap-2.5 h-8 px-3'
                  )}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {!collapsed && <span>Add Channel</span>}
                </button>
              </div>
            </div>
          </>
        )}
      </nav>

      {/* Pinned bottom section */}
      <div
        className={cn(
          'border-t border-line-subtle bg-surface shrink-0 space-y-2',
          collapsed ? 'p-2' : 'p-3'
        )}
      >
        <NavLink
          to="/settings"
          title={collapsed ? 'Settings' : undefined}
          className={({ isActive }) => navItemClass(isActive, collapsed)}
        >
          {({ isActive }) => (
            <>
              {renderActiveBar(isActive, collapsed)}
              <Settings
                className={cn(
                  'w-4 h-4 shrink-0 transition-colors duration-[var(--cs-duration-fast)]',
                  isActive ? 'text-accent' : 'text-fg-secondary group-hover:text-fg'
                )}
                aria-hidden="true"
              />
              {!collapsed && <span>Settings</span>}
            </>
          )}
        </NavLink>

        {!collapsed && <PWAInstallButton compact />}

        <div
          className={cn(
            'flex items-center rounded-[var(--cs-radius-button)] bg-surface-secondary/80 border border-line-subtle',
            collapsed ? 'justify-center p-1.5 mx-auto w-fit' : 'gap-2.5 px-2.5 py-2'
          )}
          title={user?.email || undefined}
        >
          <div className="h-7 w-7 rounded-full border border-line bg-surface overflow-hidden flex items-center justify-center text-[11px] font-semibold text-fg shrink-0">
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
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-fg truncate leading-snug">
                {user?.displayName || 'Creator'}
              </p>
              <p className="font-mono text-[11px] text-fg-muted truncate leading-tight">
                {user?.email || 'Workspace'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex overflow-x-clip bg-canvas text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--cs-z-toast)] focus:rounded-[var(--cs-radius-button)] focus:bg-accent focus:text-accent-fg focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:shadow-[var(--cs-shadow-md)]"
      >
        Skip to main content
      </a>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={cn(
          'hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-[220ms] ease-[var(--cs-ease)] z-[var(--cs-z-sticky)]',
          sidebarCollapsed ? 'w-[var(--cs-sidebar-collapsed)]' : 'w-[var(--cs-sidebar-width)]'
        )}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {/* Mobile slide-in drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[var(--cs-z-drawer)] md:hidden flex">
          <div className="w-[272px] max-w-[84vw] h-full shadow-[var(--cs-shadow-lg)] cs-drawer-in">
            {renderSidebarContent(false, true)}
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1 bg-[var(--cs-overlay)] backdrop-blur-[2px] cs-backdrop-in"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main content column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Docked sticky global command topbar */}
        <header
          aria-label="Workspace top bar"
          className="sticky top-0 z-[var(--cs-z-header)] h-[var(--cs-topbar-height)] bg-surface/95 backdrop-blur-sm border-b border-line px-3 md:px-6 flex items-center gap-2 sm:gap-3 shrink-0"
        >
          <IconButton
            label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            variant="ghost"
            size="sm"
            onClick={handleSidebarToggle}
            className="h-9 w-9"
            icon={
              <>
                <Menu className="w-4 h-4 md:hidden" aria-hidden="true" />
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4 hidden md:block" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="w-4 h-4 hidden md:block" aria-hidden="true" />
                )}
              </>
            }
          />

          <Link
            to="/"
            className="flex md:hidden items-center gap-2 font-display text-sm font-semibold tracking-tight text-fg whitespace-nowrap shrink-0"
          >
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-[6px] shrink-0" />
            <span className="hidden sm:inline">Channel Studio</span>
          </Link>

          {/* Global search */}
          <div className="relative flex-1 min-w-0 max-w-lg">
            <Search
              className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 160)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchOpen(false);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-9 pl-9 pr-10 rounded-[var(--cs-radius-input)] border border-line bg-surface-secondary/75 text-sm text-fg placeholder:text-fg-muted hover:border-line-strong focus:bg-surface focus:border-[var(--cs-focus-ring)] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)] transition-[background-color,border-color] duration-[var(--cs-duration-fast)]"
            />
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center justify-center h-5 px-1.5 rounded-[var(--cs-radius-xs)] border border-line bg-surface font-mono text-[10px] text-fg-muted absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              /
            </kbd>

            {searchOpen && trimmedQuery && (
              <div
                role="listbox"
                aria-label="Search results"
                className="absolute left-0 right-0 mt-2 rounded-[var(--cs-radius-card)] border border-line bg-surface shadow-[var(--cs-shadow-lg)] overflow-hidden z-[var(--cs-z-dropdown)] max-h-[70vh] overflow-y-auto cs-panel-in"
              >
                {!hasSearchResults ? (
                  <p className="px-4 py-4 text-xs text-fg-secondary text-center">
                    No matching channels, videos, or tasks for “{searchQuery.trim()}”.
                  </p>
                ) : (
                  <div className="divide-y divide-line-subtle">
                    {channelSearchResults.length > 0 && (
                      <div className="py-1.5">
                        <p className="px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                          Channels
                        </p>
                        {channelSearchResults.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setSearchQuery('');
                              setSearchOpen(false);
                              navigate(`/channel/${ch.id}/overview`);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-surface-hover flex items-center gap-2.5 transition-colors"
                          >
                            <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-fg truncate">{ch.name}</p>
                              <p className="font-mono text-[11px] text-fg-secondary truncate">
                                {ch.handle}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {videoSearchResults.length > 0 && (
                      <div className="py-1.5">
                        <p className="px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                          Videos & Ideas
                        </p>
                        {videoSearchResults.map((v) => {
                          const ch = channelMap.get(v.channelId);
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
                              className="w-full px-3 py-2 text-left hover:bg-surface-hover flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-fg truncate">{v.title}</p>
                                <p className="text-xs text-fg-secondary truncate">
                                  {ch ? `${ch.name} · ` : ''}
                                  {v.stage}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {taskSearchResults.length > 0 && (
                      <div className="py-1.5">
                        <p className="px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                          Tasks
                        </p>
                        {taskSearchResults.map((t) => {
                          const ch = t.channelId ? channelMap.get(t.channelId) : undefined;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setSearchQuery('');
                                setSearchOpen(false);
                                navigate('/tasks');
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-surface-hover flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="min-w-0">
                                <p
                                  className={cn(
                                    'text-sm font-medium truncate',
                                    t.done ? 'line-through text-fg-muted' : 'text-fg'
                                  )}
                                >
                                  {t.title}
                                </p>
                                <p className="text-xs text-fg-secondary truncate">
                                  {ch ? ch.name : 'Workspace'}
                                  {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                                </p>
                              </div>
                              <span className="font-mono text-[11px] text-fg-muted shrink-0">
                                {t.done ? 'Done' : 'Open'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right global action cluster */}
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => setAddChannelOpen(true)}
              className="hidden lg:inline-flex h-9 px-3.5"
            >
              Add Channel
            </Button>

            <Button
              variant="primary"
              size="sm"
              title="Quick Add Idea (N)"
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => openQuickAdd(activeChannelId)}
              className="hidden sm:inline-flex h-9 px-3.5"
            >
              <span className="hidden md:inline">Quick Add Idea</span>
              <span className="md:hidden">Idea</span>
            </Button>

            <NotificationBell />

            <IconButton
              label="Toggle color theme"
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              className="h-9 w-9"
              icon={
                <>
                  <Sun className="w-4 h-4 hidden dark:block" aria-hidden="true" />
                  <Moon className="w-4 h-4 block dark:hidden" aria-hidden="true" />
                </>
              }
            />

            <div ref={profileRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-label="Open profile menu"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="h-9 w-9 rounded-full border border-line bg-surface overflow-hidden flex items-center justify-center text-xs font-semibold text-fg hover:border-line-strong transition-colors"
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
                  className="absolute right-0 mt-2 w-64 rounded-[var(--cs-radius-card)] border border-line bg-surface shadow-[var(--cs-shadow-lg)] overflow-hidden z-[var(--cs-z-dropdown)] cs-panel-in"
                >
                  <div className="px-4 py-3 border-b border-line-subtle">
                    <p className="text-sm font-semibold text-fg truncate">
                      {user?.displayName || 'Creator'}
                    </p>
                    <p className="font-mono text-[11px] text-fg-secondary truncate mt-0.5">
                      {user?.email}
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <Link
                      to="/settings"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-[var(--cs-radius-button)] text-sm text-fg hover:bg-surface-hover transition-colors"
                    >
                      <Settings className="w-4 h-4 shrink-0 text-fg-secondary" aria-hidden="true" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        void signOut();
                      }}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-[var(--cs-radius-button)] text-sm text-danger-text hover:bg-danger-soft transition-colors"
                    >
                      <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main page container */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 md:px-6 lg:px-8 py-6 pb-24 md:pb-10 w-full max-w-[1440px] mx-auto focus:outline-none"
        >
          <ErrorBoundary variant="page" resetKey={location.pathname}>
            {children}
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile bottom navigation bar (5 slots preserved) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-[var(--cs-z-header)] h-16 bg-surface/95 backdrop-blur-sm border-t border-line grid grid-cols-5 px-1"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors',
              isActive ? 'text-accent' : 'text-fg-secondary'
            )
          }
        >
          <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
          Home
        </NavLink>
        <NavLink
          to="/tasks"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors',
              isActive ? 'text-accent' : 'text-fg-secondary'
            )
          }
        >
          <CheckSquare className="w-5 h-5" aria-hidden="true" />
          Tasks
        </NavLink>
        <button
          type="button"
          onClick={() => openQuickAdd(activeChannelId)}
          aria-label="Quick Add Idea"
          className="flex flex-col items-center justify-center"
        >
          <span className="w-9 h-9 rounded-[var(--cs-radius-button)] bg-accent text-accent-fg flex items-center justify-center shadow-[var(--cs-shadow-xs)] active:scale-95 transition-transform">
            <Plus className="w-4 h-4" aria-hidden="true" />
          </span>
        </button>
        <NavLink
          to="/calendar"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors',
              isActive ? 'text-accent' : 'text-fg-secondary'
            )
          }
        >
          <CalendarDays className="w-5 h-5" aria-hidden="true" />
          Calendar
        </NavLink>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={cn(
            'flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors',
            drawerOpen || activeChannelId ? 'text-accent' : 'text-fg-secondary'
          )}
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
          More
        </button>
      </nav>

      {/* Modals & status overlays */}
      <QuickAddModal />
      <AddChannelModal open={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
      <OfflineIndicator />

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-4 z-[var(--cs-z-toast)] flex flex-col gap-2 max-w-xs w-full pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] px-3.5 py-2.5 text-xs font-medium shadow-[var(--cs-shadow-md)] border cs-panel-in',
                t.tone === 'error'
                  ? 'bg-danger text-white border-danger'
                  : t.tone === 'success'
                  ? 'bg-fg text-canvas border-fg'
                  : 'bg-surface text-fg border-line'
              )}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100 transition-opacity shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

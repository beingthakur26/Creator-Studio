'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Search,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { DevChannelFixture, DevQuickNavItem } from '@/data/phase1Fixtures';
import { createSupabaseRepositories } from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated, onWorkspaceUpdated } from '@/lib/workspaceEvents';
import { ChannelsDropdown } from './ChannelsDropdown';
import { GlobalSearchModal } from './GlobalSearchModal';
import { ProfileMenu } from './ProfileMenu';
import { useTheme } from './ThemeProvider';

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'CS').toUpperCase();
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, mounted, toggleTheme } = useTheme();
  const supabaseConfigured = getSupabasePublicEnv().configured;

  const [channels, setChannels] = useState<DevChannelFixture[]>([]);
  const [ideasForSearch, setIdeasForSearch] = useState<DevQuickNavItem[]>([]);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const channelsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const loadShellData = useCallback(async () => {
    if (!supabaseConfigured) {
      setChannels([]);
      setIdeasForSearch([]);
      setUserEmail(null);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setUserEmail(user?.email ?? null);

      if (!user) {
        setChannels([]);
        setIdeasForSearch([]);
        return;
      }

      const repos = createSupabaseRepositories(supabase);
      const [dbChannels, dbVideos] = await Promise.all([
        repos.channels.list(),
        repos.videos.listAllActive(),
      ]);

      const mappedChannels: DevChannelFixture[] = dbChannels.map((ch) => ({
        id: ch.id,
        name: ch.name,
        handle: ch.handle,
        niche: ch.niche,
        color: ch.color,
        avatarInitials: toInitials(ch.name),
      }));

      const chMap = new Map(mappedChannels.map((c) => [c.id, c]));
      const mappedIdeas: DevQuickNavItem[] = dbVideos.map((v) => {
        const ch = chMap.get(v.channel_id);
        return {
          id: v.id,
          label: v.title || v.working_title,
          description: `${ch?.name ?? 'Channel'} · ${v.stage}`,
          href: `/channel/${v.channel_id}/ideas/${v.id}`,
          category: 'idea',
          channelColor: ch?.color,
        };
      });

      setChannels(mappedChannels);
      setIdeasForSearch(mappedIdeas);
    } catch {
      // Keep shell resilient on transient errors
    }
  }, [supabaseConfigured]);

  useEffect(() => {
    void loadShellData();
    return onWorkspaceUpdated(() => {
      void loadShellData();
    });
  }, [loadShellData, pathname]);

  // Close popovers on route change
  useEffect(() => {
    setSearchOpen(false);
    setChannelsOpen(false);
    setProfileOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  // Global keyboard shortcuts: Ctrl/Cmd+K & Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setChannelsOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setChannelsOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click-outside dismissal for desktop dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (channelsOpen && channelsRef.current && !channelsRef.current.contains(target)) {
        setChannelsOpen(false);
      }
      if (profileOpen && profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [channelsOpen, profileOpen]);

  useEffect(() => {
    if (!statusBanner) return;
    const timer = window.setTimeout(() => setStatusBanner(null), 4000);
    return () => window.clearTimeout(timer);
  }, [statusBanner]);

  const handleCreateChannel = async (input: {
    name: string;
    handle: string;
    color: string;
  }) => {
    if (!supabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    const created = await repos.channels.create(input);
    emitWorkspaceUpdated();
    setChannelsOpen(false);
    setStatusBanner(`Created channel "${created.name}".`);
    router.push(`/channel/${created.id}`);
  };

  const handleSignOut = async () => {
    if (!supabaseConfigured) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setUserEmail(null);
    setChannels([]);
    setIdeasForSearch([]);
    router.push('/login');
    router.refresh();
  };

  const isDark = !mounted || theme === 'dark';
  const userInitials = userEmail ? toInitials(userEmail.split('@')[0]) : 'CS';

  return (
    <div className="cs-ambient-canvas flex min-h-dvh flex-col">
      {/* Centered Floating Topbar */}
      <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6 sm:pt-5">
        <nav
          aria-label="Global navigation"
          className="cs-glass mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-2 rounded-2xl px-3 sm:px-4"
        >
          {/* 1. Brand */}
          <Link
            href="/"
            className="flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl px-1.5 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-fg sm:text-base">
              Creator Studio
            </span>
          </Link>

          {/* Desktop Navigation (md+) */}
          <div className="hidden md:flex items-center gap-2.5">
            {/* 2. Global Search */}
            <button
              type="button"
              onClick={() => {
                setChannelsOpen(false);
                setProfileOpen(false);
                setSearchOpen(true);
              }}
              aria-label="Open global search"
              className="flex h-10 w-[230px] lg:w-[270px] items-center justify-between rounded-xl border border-line bg-surface px-3 text-sm text-fg-secondary transition-colors hover:border-accent/60 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
                <span className="truncate">Search anything...</span>
              </span>
              <kbd className="rounded-md border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                ⌘ K
              </kbd>
            </button>

            {/* 3. Channels Dropdown */}
            <div ref={channelsRef} className="relative">
              <button
                type="button"
                aria-expanded={channelsOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setProfileOpen(false);
                  setSearchOpen(false);
                  setChannelsOpen((prev) => !prev);
                }}
                className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  channelsOpen
                    ? 'border-accent bg-surface-elevated text-fg'
                    : 'border-line bg-surface text-fg hover:bg-surface-elevated'
                }`}
              >
                <LayoutGrid className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
                <span>Channels</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-fg-muted transition-transform ${
                    channelsOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <ChannelsDropdown
                open={channelsOpen}
                onClose={() => setChannelsOpen(false)}
                channels={channels}
                onCreateChannel={handleCreateChannel}
              />
            </div>

            {/* 4. Settings */}
            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                pathname === '/settings'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-fg-secondary hover:bg-surface-elevated hover:text-fg'
              }`}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>

            {/* 5. Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-fg-secondary transition-colors hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* 6. Profile Avatar */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                aria-label="Open profile menu"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setChannelsOpen(false);
                  setSearchOpen(false);
                  setProfileOpen((prev) => !prev);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-accent bg-surface-elevated text-xs font-semibold text-fg transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                {userInitials}
              </button>

              <ProfileMenu
                open={profileOpen}
                onClose={() => setProfileOpen(false)}
                userEmail={userEmail}
                userInitials={userInitials}
                onOpenHelp={() => setHelpOpen(true)}
                onSignOut={handleSignOut}
              />
            </div>
          </div>

          {/* Mobile & Small Tablet Controls (<md) */}
          <div className="flex md:hidden items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSearchOpen(true);
              }}
              aria-label="Open search"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-fg-secondary transition-colors hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close workspace menu' : 'Open workspace menu'}
              aria-expanded={mobileMenuOpen}
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                mobileMenuOpen
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-fg-secondary hover:bg-surface-elevated hover:text-fg'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {/* Mobile Workspace Overflow Menu */}
        {mobileMenuOpen && (
          <div
            className="cs-glass mx-auto mt-3 max-w-[1120px] rounded-2xl p-4 md:hidden"
            role="dialog"
            aria-label="Workspace menu"
          >
            <div className="mb-3">
              <p className="text-sm font-semibold text-fg">Workspace menu</p>
              <p className="text-xs text-fg-secondary">Quick access</p>
            </div>

            <div className="space-y-2">
              <div className="rounded-xl border border-line-subtle bg-surface p-2">
                <p className="px-2 pb-1.5 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                  Channels ({channels.length})
                </p>
                {channels.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-fg-secondary">
                    No channels created yet.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {channels.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          router.push(`/channel/${ch.id}`);
                        }}
                        className="flex w-full min-h-[44px] items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface-elevated"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: ch.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-medium text-fg">{ch.name}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Link
                href="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-line-subtle bg-surface px-3.5 py-2.5 transition-colors hover:bg-surface-elevated"
              >
                <span className="flex items-center gap-3">
                  <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium text-fg">Settings</span>
                    <span className="block text-xs text-fg-secondary">Workspace preferences</span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-line-subtle bg-surface px-3.5 py-2.5 text-left transition-colors hover:bg-surface-elevated"
              >
                <span className="flex items-center gap-3">
                  {isDark ? (
                    <Sun className="h-4 w-4 text-accent" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4 text-accent" aria-hidden="true" />
                  )}
                  <span>
                    <span className="block text-sm font-medium text-fg">Appearance</span>
                    <span className="block text-xs text-fg-secondary">
                      {isDark ? 'Dark mode active' : 'Light mode active'}
                    </span>
                  </span>
                </span>
                <span className="font-mono text-xs text-accent">Switch</span>
              </button>

              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-line-subtle bg-surface px-3.5 py-2.5 transition-colors hover:bg-surface-elevated"
              >
                <span className="flex items-center gap-3">
                  <User className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium text-fg">Profile</span>
                    <span className="block text-xs text-fg-secondary">Account details and sign out</span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </header>

      {statusBanner && (
        <div className="mx-auto mt-4 w-full max-w-[1120px] px-4 sm:px-6" role="status">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-xs sm:text-sm text-fg">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss message"
              className="rounded-md p-1 text-fg-secondary hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        channels={channels}
        ideas={ideasForSearch}
      />

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setHelpOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Help and feedback"
        >
          <div
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-fg">Help &amp; feedback</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-fg-secondary">
              Creator Studio is connected to Supabase Auth &amp; PostgreSQL. Use{' '}
              <span className="font-mono text-fg">⌘K</span> /{' '}
              <span className="font-mono text-fg">Ctrl+K</span> for quick navigation.
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

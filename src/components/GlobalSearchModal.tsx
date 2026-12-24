'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import type { DevChannelFixture, DevQuickNavItem } from '@/data/phase1Fixtures';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  channels: DevChannelFixture[];
  ideas: DevQuickNavItem[];
}

export function GlobalSearchModal({
  open,
  onClose,
  channels,
  ideas,
}: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const quickNavItems = useMemo<DevQuickNavItem[]>(() => {
    const firstChannelId = channels[0]?.id;
    return [
      {
        id: 'nav-channels',
        label: 'Workspace',
        description: 'Browse your connected channels and calendar',
        href: '/',
        category: 'quick',
      },
      ...(firstChannelId
        ? [
            {
              id: 'nav-ideas',
              label: 'Ideas',
              description: `Open ideas for ${channels[0].name}`,
              href: `/channel/${firstChannelId}/ideas`,
              category: 'quick' as const,
            },
          ]
        : []),
      {
        id: 'nav-settings',
        label: 'Settings',
        description: 'Manage workspace preferences',
        href: '/settings',
        category: 'quick',
      },
    ];
  }, [channels]);

  const allItems = useMemo<DevQuickNavItem[]>(() => {
    const channelItems: DevQuickNavItem[] = channels.map((ch) => ({
      id: `ch-${ch.id}`,
      label: ch.name,
      description: `${ch.handle}${ch.niche ? ` · ${ch.niche}` : ''}`,
      href: `/channel/${ch.id}`,
      category: 'channel',
      channelColor: ch.color,
    }));

    if (!query.trim()) {
      return [...channelItems.slice(0, 3), ...quickNavItems];
    }

    const q = query.trim().toLowerCase();
    return [...channelItems, ...ideas, ...quickNavItems].filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [channels, ideas, quickNavItems, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 10);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= allItems.length) {
      setActiveIndex(0);
    }
  }, [allItems.length, activeIndex]);

  if (!open) return null;

  const selectItem = (item: DevQuickNavItem) => {
    onClose();
    router.push(item.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (allItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % allItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (allItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + allItems.length) % allItems.length);
      }
      return;
    }
    if (e.key === 'Enter' && allItems[activeIndex]) {
      e.preventDefault();
      selectItem(allItems[activeIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-20 sm:pt-24 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        className="cs-glass w-full max-w-[480px] rounded-2xl p-3 text-fg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-accent"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search channels, ideas, scripts..."
            aria-label="Search channels, ideas, scripts"
            className="h-11 w-full rounded-xl border border-accent bg-surface pl-10 pr-3 text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent/35"
          />
        </div>

        <div className="mt-3 px-1">
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-fg-muted">
            {query.trim() ? 'Results' : 'Quick navigation'}
          </p>
        </div>

        <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto" role="listbox" aria-label="Search results">
          {allItems.length === 0 ? (
            <li className="rounded-xl border border-line-subtle bg-surface px-3.5 py-4 text-center text-sm text-fg-secondary">
              No matching channels, ideas, or destinations.
            </li>
          ) : (
            allItems.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={isActive}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                    className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-accent/60 bg-surface-elevated'
                        : 'border-line-subtle bg-surface hover:bg-surface-elevated'
                    }`}
                  >
                    {item.channelColor ? (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.channelColor }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-fg">{item.label}</p>
                      <p className="truncate text-xs text-fg-secondary">{item.description}</p>
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="mt-3 border-t border-line-subtle px-1 pt-2.5 font-mono text-[11px] text-fg-muted">
          Use ↑ ↓ to navigate · Enter to open · Esc to close
        </div>
      </div>
    </div>
  );
}

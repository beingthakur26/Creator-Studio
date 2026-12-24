'use client';

import { useRouter } from 'next/navigation';
import { HelpCircle, LogOut, User } from 'lucide-react';

interface ProfileMenuProps {
  open: boolean;
  onClose: () => void;
  userEmail: string | null;
  userInitials: string;
  onOpenHelp: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileMenu({
  open,
  onClose,
  userEmail,
  userInitials,
  onOpenHelp,
  onSignOut,
}: ProfileMenuProps) {
  const router = useRouter();

  if (!open) return null;

  return (
    <div
      className="cs-glass absolute right-0 top-[calc(100%+10px)] z-50 w-[260px] rounded-2xl p-2 text-fg"
      role="menu"
      aria-label="Profile menu"
    >
      <div className="flex items-center gap-3 border-b border-line-subtle px-2.5 py-2.5">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent bg-surface-elevated text-xs font-semibold text-fg"
          aria-hidden="true"
        >
          {userInitials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-fg">
            {userEmail ? 'Creator account' : 'Not signed in'}
          </p>
          <p className="truncate font-mono text-xs text-fg-secondary">
            {userEmail ?? 'Sign in to sync'}
          </p>
        </div>
      </div>

      <div className="mt-1.5 space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            router.push('/profile');
          }}
          className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-fg transition-colors hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <User className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
          Profile
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenHelp();
          }}
          className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-fg transition-colors hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <HelpCircle className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
          Help &amp; feedback
        </button>
      </div>

      <div className="mt-1.5 border-t border-line-subtle pt-1.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            void onSignOut();
          }}
          className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[var(--cs-danger)] transition-colors hover:bg-[var(--cs-danger-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );
}

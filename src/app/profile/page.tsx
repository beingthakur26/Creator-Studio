'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, ShieldCheck, User } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';

export default function ProfilePage() {
  const router = useRouter();
  const configured = getSupabasePublicEnv().configured;
  const [loading, setLoading] = useState(configured);
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        setEmail(data.user?.email ?? null);
        setUserId(data.user?.id ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [configured]);

  const handleSignOut = async () => {
    if (!configured) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-line-subtle pb-5">
        <Link
          href="/"
          className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Workspace
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">
          Profile
        </h1>
        <p className="mt-1 text-sm text-fg-secondary">
          Supabase authentication status and account session.
        </p>
      </div>

      {!configured ? (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-accent" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-fg">
                Supabase development environment pending
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-fg-secondary">
                Once your Supabase development project is approved and{' '}
                <span className="font-mono">next-app/.env.local</span> is configured,
                sign-in, email verification, password reset, and RLS-isolated user profiles
                activate automatically.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/login"
                  className="inline-flex min-h-[38px] items-center rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
                >
                  Preview Login page
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex min-h-[38px] items-center rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
                >
                  Preview Signup page
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : loading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
      ) : (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
                <User className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-fg">{email ?? 'Not signed in'}</p>
                {userId ? (
                  <p className="font-mono text-xs text-fg-muted">UID: {userId}</p>
                ) : null}
              </div>
            </div>

            {userId ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            ) : (
              <Link
                href="/login"
                className="inline-flex min-h-[40px] items-center rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover"
              >
                Sign in
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

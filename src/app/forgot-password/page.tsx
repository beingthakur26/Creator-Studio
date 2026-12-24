'use client';

import { useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';

export default function ForgotPasswordPage() {
  const configured = getSupabasePublicEnv().configured;
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configured) {
      setError('Supabase environment variables are not configured in next-app/.env.local.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setSent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-fg">Reset password</h1>
            <p className="text-xs text-fg-secondary">
              Receive a password reset link by email.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-3 text-xs text-fg"
          >
            {error}
          </div>
        )}

        {sent ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-xl border border-accent/40 bg-accent-soft p-3 text-xs text-fg">
              If an account exists for <span className="font-mono">{email}</span>, a password reset link has been sent.
            </p>
            <Link
              href="/login"
              className="flex h-10 w-full items-center justify-center rounded-xl border border-line bg-canvas text-xs font-medium text-fg hover:bg-surface-elevated"
            >
              Return to Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-medium text-fg-secondary">
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

import { ShieldAlert } from 'lucide-react';
import { Button, Card } from '@/src/components/ui';
import { useAuth } from '@/src/contexts/AuthContext';

export function LoginPage({ accessDenied = false }: { accessDenied?: boolean }) {
  const { user, authError, signIn, signOut } = useAuth();

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-canvas text-fg">
      {/* Left studio hero photo */}
      <div className="relative hidden lg:block lg:col-span-7 overflow-hidden bg-[#111619]">
        <img
          src="/src/assets/images/studio_hero_banner_1797684741120.jpg"
          alt="Modern creator editing studio desk"
          className="w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111619] via-[#111619]/40 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 max-w-lg text-white">
          <p className="text-[11px] font-mono font-medium tracking-wide text-white/75 mb-3">
            MULTI-CHANNEL PRODUCTION
          </p>
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight text-balance">
            Every video from first spark to post-publish analysis.
          </h1>
          <p className="mt-3 text-sm text-white/75 leading-relaxed">
            Run multiple YouTube channels from one workspace with shared calendars, versioned scripts, channel bibles, and AI drafting grounded in each channel&apos;s voice.
          </p>
        </div>
      </div>

      {/* Right auth card */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2.5 mb-8">
            <img src="/icon.svg" alt="" className="w-8 h-8 rounded-[var(--cs-radius-button)]" />
            <span className="font-display text-lg font-semibold tracking-tight text-fg">
              Channel Studio
            </span>
          </div>

          {accessDenied ? (
            <Card padding="lg" className="border-[var(--cs-error-border)] space-y-4">
              <div className="flex items-center gap-2.5 text-danger-text">
                <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h2 className="cs-section-title text-danger-text">Access denied</h2>
              </div>
              <p className="text-sm text-fg-secondary leading-relaxed">
                Signed in as <strong className="font-medium text-fg">{user?.email}</strong>, which is not listed in this studio&apos;s allowed emails.
              </p>
              <Button variant="secondary" fullWidth onClick={() => void signOut()}>
                Sign out
              </Button>
            </Card>
          ) : (
            <Card padding="lg" className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-tight text-fg">
                  Sign in to your studio
                </h2>
                <p className="mt-1.5 text-sm text-fg-secondary leading-relaxed">
                  Sign in with Google to open your private, isolated creator workspace.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-[var(--cs-radius-button)] border border-[var(--cs-error-border)] bg-danger-soft px-3 py-2 text-xs text-danger-text"
                >
                  {authError}
                </div>
              )}

              <Button
                variant="outline"
                size="lg"
                fullWidth
                onClick={() => void signIn()}
                leftIcon={
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
                    <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
                    <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                }
              >
                Continue with Google
              </Button>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

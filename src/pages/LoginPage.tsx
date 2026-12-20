import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';

export function LoginPage({ accessDenied = false }: { accessDenied?: boolean }) {
  const { user, authError, signIn, signOut } = useAuth();

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F7F8FA] dark:bg-[#0B0D11]">
      {/* Left studio hero photo */}
      <div className="relative hidden lg:block lg:col-span-7 overflow-hidden bg-[#0B0D11]">
        <img
          src="/src/assets/images/studio_hero_banner_1797684741120.jpg"
          alt="Modern creator editing studio desk"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11] via-[#0B0D11]/35 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 max-w-lg text-white">
          <p className="text-xs font-mono tracking-wide text-blue-300 mb-3">
            MULTI-CHANNEL PRODUCTION
          </p>
          <h1 className="font-display text-3xl font-bold leading-tight text-balance">
            Every video from first spark to post-publish analysis.
          </h1>
          <p className="mt-3 text-sm text-slate-300 leading-relaxed">
            Run 4–5 YouTube channels from one workspace with shared calendars, versioned scripts, channel bibles, and AI drafting grounded in each channel&apos;s voice.
          </p>
        </div>
      </div>

      {/* Right auth card */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2.5 mb-8">
            <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Channel Studio
            </span>
          </div>

          {accessDenied ? (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#13161C] p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h2 className="font-display text-base font-semibold">Access denied</h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Signed in as <strong className="text-slate-900 dark:text-slate-100">{user?.email}</strong>, which is not listed in this studio&apos;s allowed emails.
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity"
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Sign in to your studio
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                  Sign in with Google to open your private, isolated creator workspace.
                </p>
              </div>

              {authError && (
                <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void signIn()}
                className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                  <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
                  <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
                  <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                </svg>
                Continue with Google
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

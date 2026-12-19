import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-8 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
          <Compass className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tracking-wide">
            404
          </p>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Page not found
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            The page you&apos;re looking for doesn&apos;t exist or may have moved.
          </p>
        </div>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

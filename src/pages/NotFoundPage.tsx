import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Card } from '@/src/components/ui';

export function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <Card padding="lg" className="max-w-md w-full text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-[var(--cs-radius-card)] bg-surface-secondary border border-line-subtle flex items-center justify-center text-fg-secondary">
          <Compass className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-medium text-accent tracking-wide">404</p>
          <h1 className="font-display text-xl font-semibold text-fg">Page not found</h1>
          <p className="text-sm text-fg-secondary leading-relaxed">
            The page you&apos;re looking for doesn&apos;t exist or may have moved.
          </p>
        </div>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}

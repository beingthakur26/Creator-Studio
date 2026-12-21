import type { ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

export interface SectionHeaderProps {
  title: string;
  description?: string;
  kicker?: string;
  actions?: ReactNode;
  size?: 'page' | 'section';
  className?: string;
}

export function SectionHeader({
  title,
  description,
  kicker,
  actions,
  size = 'section',
  className,
}: SectionHeaderProps) {
  const HeadingTag = size === 'page' ? 'h1' : 'h2';

  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between',
        className
      )}
    >
      <div className="min-w-0 space-y-1">
        {kicker && (
          <p className="font-mono text-[11px] font-medium tracking-wide text-fg-secondary">
            {kicker}
          </p>
        )}
        <HeadingTag className={cn(size === 'page' ? 'cs-page-title' : 'cs-section-title')}>
          {title}
        </HeadingTag>
        {description && (
          <p className="text-sm text-fg-secondary leading-relaxed max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

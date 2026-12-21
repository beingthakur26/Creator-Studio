import type { HTMLAttributes } from 'react';
import { cn } from '@/src/lib/utils';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'rect' | 'circle';
}

export function Skeleton({ variant = 'rect', className, ...props }: SkeletonProps) {
  const shapeClass =
    variant === 'circle'
      ? 'rounded-full'
      : variant === 'text'
      ? 'h-4 rounded-[var(--cs-radius-xs)]'
      : 'rounded-[var(--cs-radius-button)]';

  return (
    <div
      aria-hidden="true"
      className={cn('bg-surface-secondary animate-pulse', shapeClass, className)}
      {...props}
    />
  );
}

export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          variant="text"
          className={idx === lines - 1 ? 'w-3/4' : 'w-full'}
        />
      ))}
    </div>
  );
}

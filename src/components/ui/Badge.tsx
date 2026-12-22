import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'accent';
export type BadgeSize = 'sm' | 'md';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-surface-secondary text-fg-secondary border-line',
  success: 'bg-success-soft text-success-text border-[var(--cs-success-border)]',
  warning: 'bg-warning-soft text-warning-text border-[var(--cs-warning-border)]',
  error: 'bg-danger-soft text-danger-text border-[var(--cs-error-border)]',
  info: 'bg-info-soft text-info-text border-[var(--cs-info-border)]',
  accent: 'bg-accent-soft text-accent-text border-[var(--cs-accent-border)]',
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-[11px] leading-tight gap-1',
  md: 'px-2.5 py-1 text-xs leading-tight gap-1.5',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  mono?: boolean;
  icon?: ReactNode;
}

export function Badge({
  variant = 'default',
  size = 'sm',
  mono = false,
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[var(--cs-radius-sm)] border font-medium whitespace-nowrap shrink-0',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        mono && 'font-mono tabular-nums tracking-tight',
        className
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}

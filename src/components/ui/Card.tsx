import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/src/lib/utils';

export type CardVariant = 'default' | 'elevated' | 'interactive' | 'muted';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-surface border border-line',
  elevated: 'bg-surface-elevated border border-line shadow-[var(--cs-shadow-sm)]',
  interactive:
    'bg-surface border border-line hover:border-line-strong hover:bg-surface-elevated transition-[background-color,border-color] duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)]',
  muted: 'bg-surface-secondary border border-line-subtle',
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-[var(--cs-card-padding-sm)]',
  md: 'p-[var(--cs-card-padding)]',
  lg: 'p-6',
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = 'default', padding = 'md', className, ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn(
        'rounded-[var(--cs-radius-card)] text-fg',
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        className
      )}
      {...props}
    />
  );
});

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-start justify-between gap-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('cs-card-title', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-sm text-fg-secondary leading-relaxed', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mt-4', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mt-4 pt-4 border-t border-line-subtle flex items-center justify-end gap-2',
        className
      )}
      {...props}
    />
  );
}

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-fg border border-transparent hover:bg-accent-hover active:bg-accent-active',
  secondary:
    'bg-surface-secondary text-fg border border-transparent hover:bg-surface-hover active:border-line-strong',
  outline:
    'bg-surface text-fg border border-line hover:bg-surface-elevated hover:border-line-strong active:bg-surface-secondary',
  ghost:
    'bg-transparent text-fg-secondary border border-transparent hover:bg-surface-hover hover:text-fg active:bg-surface-secondary',
  destructive:
    'bg-danger text-white border border-transparent hover:opacity-90 active:opacity-85',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-[var(--cs-control-sm)] px-3 text-[13px] gap-1.5',
  md: 'h-[var(--cs-control-md)] px-4 text-sm gap-2',
  lg: 'h-[var(--cs-control-lg)] px-5 text-[15px] gap-2',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-[var(--cs-control-sm)] w-[var(--cs-control-sm)]',
  md: 'h-[var(--cs-control-md)] w-[var(--cs-control-md)]',
  lg: 'h-[var(--cs-control-lg)] w-[var(--cs-control-lg)]',
};

const BASE_CLASSES =
  'inline-flex items-center justify-center rounded-[var(--cs-radius-button)] font-medium leading-none whitespace-nowrap shrink-0 select-none transition-[background-color,border-color,color,opacity] duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)] disabled:opacity-50 disabled:pointer-events-none';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth = false,
    disabled,
    type = 'button',
    className,
    children,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        BASE_CLASSES,
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
      )}
      {children}
      {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    icon,
    variant = 'ghost',
    size = 'md',
    loading = false,
    disabled,
    type = 'button',
    title,
    className,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-label={label}
      aria-busy={loading || undefined}
      title={title ?? label}
      className={cn(BASE_CLASSES, VARIANT_CLASSES[variant], ICON_SIZE_CLASSES[size], className)}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : icon}
    </button>
  );
});

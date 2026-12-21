import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export type ControlSize = 'sm' | 'md' | 'lg';

const INPUT_SIZE_CLASSES: Record<ControlSize, string> = {
  sm: 'h-[var(--cs-control-sm)] text-[13px] px-2.5',
  md: 'h-[var(--cs-control-md)] text-sm px-3',
  lg: 'h-[var(--cs-control-lg)] text-[15px] px-3.5',
};

const FIELD_BASE =
  'w-full rounded-[var(--cs-radius-input)] border bg-surface text-fg placeholder:text-fg-muted transition-[border-color,background-color,color] duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)] disabled:opacity-55 disabled:bg-surface-secondary disabled:cursor-not-allowed';

const FIELD_BORDER_DEFAULT =
  'border-line hover:border-line-strong focus:border-[var(--cs-focus-ring)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--cs-focus-ring)]';

const FIELD_BORDER_INVALID =
  'border-danger focus:border-danger focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-danger';

function FieldWrapper({
  id,
  label,
  hint,
  error,
  required,
  className,
  children,
}: {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (!label && !hint && !error) {
    return <>{children}</>;
  }
  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={id}
          className="block text-[13px] font-medium text-fg leading-snug"
        >
          {label}
          {required && (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger-text leading-snug">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-fg-secondary leading-snug">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  size?: ControlSize;
  mono?: boolean;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id: providedId,
    label,
    hint,
    error,
    invalid,
    required,
    size = 'md',
    mono = false,
    leftAddon,
    rightAddon,
    wrapperClassName,
    className,
    'aria-describedby': ariaDescribedBy,
    ...props
  },
  ref
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const isInvalid = Boolean(invalid || error);
  const describedBy =
    [ariaDescribedBy, error ? `${id}-error` : hint ? `${id}-hint` : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  const inputEl = (
    <div className="relative flex items-center w-full">
      {leftAddon && (
        <span
          className="pointer-events-none absolute left-3 inline-flex items-center text-fg-secondary"
          aria-hidden="true"
        >
          {leftAddon}
        </span>
      )}
      <input
        ref={ref}
        id={id}
        required={required}
        aria-invalid={isInvalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          FIELD_BASE,
          INPUT_SIZE_CLASSES[size],
          isInvalid ? FIELD_BORDER_INVALID : FIELD_BORDER_DEFAULT,
          mono && 'font-mono text-[13px]',
          Boolean(leftAddon) && 'pl-9',
          Boolean(rightAddon) && 'pr-9',
          className
        )}
        {...props}
      />
      {rightAddon && (
        <span className="absolute right-2.5 inline-flex items-center text-fg-secondary">
          {rightAddon}
        </span>
      )}
    </div>
  );

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      {inputEl}
    </FieldWrapper>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  mono?: boolean;
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    id: providedId,
    label,
    hint,
    error,
    invalid,
    required,
    mono = false,
    rows = 4,
    wrapperClassName,
    className,
    'aria-describedby': ariaDescribedBy,
    ...props
  },
  ref
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const isInvalid = Boolean(invalid || error);
  const describedBy =
    [ariaDescribedBy, error ? `${id}-error` : hint ? `${id}-hint` : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        required={required}
        aria-invalid={isInvalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          FIELD_BASE,
          'px-3 py-2.5 text-sm leading-relaxed min-h-[88px] resize-y',
          isInvalid ? FIELD_BORDER_INVALID : FIELD_BORDER_DEFAULT,
          mono && 'font-mono text-[13px]',
          className
        )}
        {...props}
      />
    </FieldWrapper>
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  size?: ControlSize;
  mono?: boolean;
  options?: SelectOption[];
  placeholder?: string;
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id: providedId,
    label,
    hint,
    error,
    invalid,
    required,
    size = 'md',
    mono = false,
    options,
    placeholder,
    wrapperClassName,
    className,
    children,
    'aria-describedby': ariaDescribedBy,
    ...props
  },
  ref
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const isInvalid = Boolean(invalid || error);
  const describedBy =
    [ariaDescribedBy, error ? `${id}-error` : hint ? `${id}-hint` : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative flex items-center w-full">
        <select
          ref={ref}
          id={id}
          required={required}
          aria-invalid={isInvalid || undefined}
          aria-describedby={describedBy}
          className={cn(
            FIELD_BASE,
            INPUT_SIZE_CLASSES[size],
            'appearance-none pr-9 cursor-pointer',
            isInvalid ? FIELD_BORDER_INVALID : FIELD_BORDER_DEFAULT,
            mono && 'font-mono text-[13px]',
            className
          )}
          {...props}
        >
          {placeholder !== undefined && (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          )}
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 w-4 h-4 text-fg-secondary"
          aria-hidden="true"
        />
      </div>
    </FieldWrapper>
  );
});

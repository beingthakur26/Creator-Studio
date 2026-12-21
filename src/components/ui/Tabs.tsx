import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
}

export type TabsVariant = 'underline' | 'segmented';

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: TabsVariant;
  ariaLabel: string;
  idPrefix?: string;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  variant = 'underline',
  ariaLabel,
  idPrefix,
  className,
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const enabledIndices = items
      .map((item, i) => (item.disabled ? -1 : i))
      .filter((i) => i !== -1);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(idx);
    let nextIdx: number | undefined;

    if (e.key === 'ArrowRight') {
      nextIdx = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (e.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      nextIdx = enabledIndices[0];
    } else if (e.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIdx !== undefined) {
      e.preventDefault();
      refs.current[nextIdx]?.focus();
      onChange(items[nextIdx].value);
    }
  };

  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center gap-1 p-1 rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle overflow-x-auto max-w-full',
          className
        )}
      >
        {items.map((item, idx) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                refs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={idPrefix ? `${idPrefix}-tab-${item.value}` : undefined}
              aria-selected={active}
              aria-controls={idPrefix ? `${idPrefix}-panel-${item.value}` : undefined}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={cn(
                'inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--cs-radius-sm)] text-[13px] font-medium whitespace-nowrap shrink-0 transition-[background-color,color,box-shadow] duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)] disabled:opacity-45 disabled:pointer-events-none',
                active
                  ? 'bg-surface text-fg shadow-[var(--cs-shadow-xs)]'
                  : 'text-fg-secondary hover:text-fg'
              )}
            >
              {item.icon && (
                <span className="inline-flex shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="font-mono tabular-nums text-[11px] text-fg-muted">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'flex items-center gap-1 border-b border-line overflow-x-auto max-w-full',
        className
      )}
    >
      {items.map((item, idx) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="tab"
            id={idPrefix ? `${idPrefix}-tab-${item.value}` : undefined}
            aria-selected={active}
            aria-controls={idPrefix ? `${idPrefix}-panel-${item.value}` : undefined}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'relative inline-flex items-center gap-1.5 h-10 px-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)] disabled:opacity-45 disabled:pointer-events-none',
              active ? 'text-fg' : 'text-fg-secondary hover:text-fg'
            )}
          >
            {item.icon && (
              <span className="inline-flex shrink-0" aria-hidden="true">
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className="font-mono tabular-nums text-[11px] text-fg-muted">
                {item.count}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-px h-0.5 bg-accent rounded-full"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idPrefix,
  value,
  activeValue,
  children,
  className,
}: {
  idPrefix?: string;
  value: string;
  activeValue: string;
  children: ReactNode;
  className?: string;
}) {
  if (value !== activeValue) return null;
  return (
    <div
      role="tabpanel"
      id={idPrefix ? `${idPrefix}-panel-${value}` : undefined}
      aria-labelledby={idPrefix ? `${idPrefix}-tab-${value}` : undefined}
      tabIndex={0}
      className={cn('focus:outline-none', className)}
    >
      {children}
    </div>
  );
}

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

export interface DropdownItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

export interface DropdownProps {
  trigger: ReactNode;
  triggerLabel?: string;
  items: DropdownItem[];
  align?: 'start' | 'end';
  className?: string;
  menuClassName?: string;
}

export function Dropdown({
  trigger,
  triggerLabel,
  items,
  align = 'end',
  className,
  menuClassName,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);

    const firstEnabled = items.findIndex((i) => !i.disabled);
    if (firstEnabled !== -1) {
      requestAnimationFrame(() => itemRefs.current[firstEnabled]?.focus());
    }

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, items]);

  const moveFocus = (currentIdx: number, direction: 1 | -1 | 'first' | 'last') => {
    const enabled = items.map((i, idx) => (i.disabled ? -1 : idx)).filter((idx) => idx !== -1);
    if (enabled.length === 0) return;

    let target: number;
    if (direction === 'first') {
      target = enabled[0];
    } else if (direction === 'last') {
      target = enabled[enabled.length - 1];
    } else {
      const pos = enabled.indexOf(currentIdx);
      target = enabled[(pos + direction + enabled.length) % enabled.length];
    }
    itemRefs.current[target]?.focus();
  };

  const handleMenuKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveFocus(idx, 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveFocus(idx, -1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      moveFocus(idx, 'first');
    } else if (e.key === 'End') {
      e.preventDefault();
      moveFocus(idx, 'last');
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center justify-center rounded-[var(--cs-radius-button)]"
      >
        {trigger}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={cn(
            'absolute top-full mt-1.5 z-[var(--cs-z-dropdown)] min-w-[184px] rounded-[var(--cs-radius-card)] border border-line bg-surface p-1 shadow-[var(--cs-shadow-md)]',
            align === 'end' ? 'right-0' : 'left-0',
            menuClassName
          )}
        >
          {items.map((item, idx) => (
            <div key={item.id}>
              {item.separatorBefore && (
                <div role="separator" className="my-1 border-t border-line-subtle" />
              )}
              <button
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onKeyDown={(e) => handleMenuKeyDown(e, idx)}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  triggerRef.current?.focus();
                  item.onSelect();
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-[var(--cs-radius-sm)] px-2.5 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)] disabled:opacity-45 disabled:pointer-events-none',
                  item.destructive
                    ? 'text-danger-text hover:bg-danger-soft'
                    : 'text-fg hover:bg-surface-hover'
                )}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {item.icon && (
                    <span className="inline-flex shrink-0 opacity-80" aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.shortcut && (
                  <span className="font-mono text-[11px] text-fg-muted shrink-0">
                    {item.shortcut}
                  </span>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

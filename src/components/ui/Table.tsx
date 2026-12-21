import type { HTMLAttributes, ReactNode, TableHTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string;
}

export function Table({ className, wrapperClassName, children, ...props }: TableProps) {
  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-[var(--cs-radius-card)] border border-line bg-surface',
        wrapperClassName
      )}
    >
      <table className={cn('w-full border-collapse text-left text-sm', className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        'bg-surface-elevated border-b border-line text-xs font-medium text-fg-secondary',
        className
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn('divide-y divide-line-subtle', className)} {...props} />;
}

export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  interactive?: boolean;
}

export function TableRow({ interactive = false, className, ...props }: TableRowProps) {
  return (
    <tr
      className={cn(
        'transition-colors duration-[var(--cs-duration-fast)] ease-[var(--cs-ease)]',
        interactive && 'hover:bg-surface-hover cursor-pointer',
        className
      )}
      {...props}
    />
  );
}

export interface TableHeadProps extends ThHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
  sortable?: boolean;
  sortDirection?: 'asc' | 'desc' | null;
  onSort?: () => void;
}

export function TableHead({
  align = 'left',
  mono = false,
  sortable = false,
  sortDirection = null,
  onSort,
  className,
  children,
  ...props
}: TableHeadProps) {
  const alignClass =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  const ariaSort = sortable
    ? sortDirection === 'asc'
      ? 'ascending'
      : sortDirection === 'desc'
      ? 'descending'
      : 'none'
    : undefined;

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={cn(
        'h-10 px-4 font-medium whitespace-nowrap align-middle text-fg-secondary',
        alignClass,
        mono && 'font-mono text-[11px]',
        className
      )}
      {...props}
    >
      {sortable && onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'inline-flex items-center gap-1 hover:text-fg transition-colors whitespace-nowrap',
            align === 'right' && 'flex-row-reverse'
          )}
        >
          <span>{children}</span>
          {sortDirection === 'asc' ? (
            <ArrowUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : sortDirection === 'desc' ? (
            <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowUpDown className="w-3.5 h-3.5 opacity-50 shrink-0" aria-hidden="true" />
          )}
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
  muted?: boolean;
}

export function TableCell({
  align = 'left',
  mono = false,
  muted = false,
  className,
  ...props
}: TableCellProps) {
  const alignClass =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

  return (
    <td
      className={cn(
        'px-4 py-3 align-middle text-sm',
        alignClass,
        muted ? 'text-fg-secondary' : 'text-fg',
        mono && 'font-mono tabular-nums text-[12px]',
        className
      )}
      {...props}
    />
  );
}

export function TableEmpty({
  colSpan,
  children,
}: {
  colSpan: number;
  children: ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-fg-secondary">
        {children}
      </td>
    </tr>
  );
}

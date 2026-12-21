import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { PERMISSION_SUMMARY_MARKER } from '@/src/data/firestoreDebug';
import { cn } from '@/src/lib/utils';
import { Badge } from './Badge';
import { Button } from './Button';
import { Skeleton } from './Skeleton';

export function ChannelAvatar({
  src,
  name,
  color,
  size = 'md',
}: {
  src?: string;
  name: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dims =
    size === 'xs'
      ? 'w-5 h-5 text-[10px]'
      : size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
      ? 'w-14 h-14 text-lg'
      : 'w-9 h-9 text-sm';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(
          dims,
          'rounded-[var(--cs-radius-button)] object-cover shrink-0 bg-surface-secondary'
        )}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={cn(
        dims,
        'rounded-[var(--cs-radius-button)] shrink-0 flex items-center justify-center font-display font-semibold text-white select-none bg-fg'
      )}
      style={color ? { backgroundColor: color } : undefined}
      aria-label={name}
    >
      {initials || 'C'}
    </div>
  );
}

export function AiBadge() {
  return (
    <Badge variant="info" size="sm" mono className="px-1.5 text-[10px] font-semibold tracking-wide">
      AI
    </Badge>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-[var(--cs-radius-card)] border border-dashed border-line-strong bg-surface p-8 text-center">
      <h3 className="cs-card-title">{title}</h3>
      <p className="mt-1.5 text-sm text-fg-secondary max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-4 flex justify-center">
          <Button variant="primary" size="md" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

function parseBannerMessage(message: string): { text: string; permissionSummary?: string } {
  const trimmed = message.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { permissionSummary?: unknown };
      if (typeof parsed?.permissionSummary === 'string' && parsed.permissionSummary.trim()) {
        return { text: message, permissionSummary: parsed.permissionSummary.trim() };
      }
    } catch {
      // Not JSON — fall through to marker check
    }
  }
  const idx = message.indexOf(PERMISSION_SUMMARY_MARKER);
  if (idx !== -1) {
    return {
      text: message.slice(0, idx).trimEnd(),
      permissionSummary: message.slice(idx + PERMISSION_SUMMARY_MARKER.length).trim(),
    };
  }
  return { text: message };
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { text, permissionSummary } = parseBannerMessage(message);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cs-radius-button)] border border-[var(--cs-error-border)] bg-danger-soft px-4 py-3 text-sm text-danger-text"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <span className="break-words">{text}</span>
          {permissionSummary && (
            <div className="mt-1 text-xs font-mono opacity-90 break-words">
              {permissionSummary}
            </div>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-medium underline underline-offset-2 hover:opacity-80 shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export { Modal, ConfirmationDialog, type ModalProps, type ConfirmationDialogProps } from './Dialog';
export {
  Button,
  IconButton,
  type ButtonProps,
  type ButtonVariant,
  type ButtonSize,
  type IconButtonProps,
} from './Button';
export {
  Input,
  Textarea,
  Select,
  type ControlSize,
  type InputProps,
  type TextareaProps,
  type SelectProps,
  type SelectOption,
} from './FormControls';
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  type CardProps,
  type CardVariant,
  type CardPadding,
} from './Card';
export { Badge, type BadgeProps, type BadgeVariant, type BadgeSize } from './Badge';
export { Tabs, TabPanel, type TabItem, type TabsProps, type TabsVariant } from './Tabs';
export { SectionHeader, type SectionHeaderProps } from './SectionHeader';
export {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmpty,
  type TableProps,
  type TableRowProps,
  type TableHeadProps,
  type TableCellProps,
} from './Table';
export { Skeleton, SkeletonText, type SkeletonProps } from './Skeleton';
export { Dropdown, type DropdownItem, type DropdownProps } from './Dropdown';
export { Tooltip, type TooltipProps, type TooltipSide } from './Tooltip';

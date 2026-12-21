import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { Button, IconButton } from './Button';
import { Input } from './FormControls';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  maxWidth = 'max-w-lg',
  initialFocusRef,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = requestAnimationFrame(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
      } else {
        const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        if (firstFocusable) firstFocusable.focus();
        else dialogRef.current?.focus();
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[var(--cs-z-modal)] flex items-center justify-center bg-[var(--cs-overlay)] backdrop-blur-[2px] p-4 cs-backdrop-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'w-full rounded-[var(--cs-radius-modal)] border border-line bg-surface text-fg shadow-[var(--cs-shadow-lg)] max-h-[90vh] flex flex-col focus:outline-none cs-panel-in',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-line-subtle">
          <div className="min-w-0 space-y-0.5">
            <h2 id={titleId} className="cs-section-title">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-sm text-fg-secondary leading-relaxed">
                {description}
              </p>
            )}
          </div>
          <IconButton
            label="Close modal"
            variant="ghost"
            size="sm"
            onClick={onClose}
            icon={<X className="w-4 h-4" aria-hidden="true" />}
          />
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-line-subtle">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  loading?: boolean;
  requireConfirmText?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  loading = false,
  requireConfirmText,
  onConfirm,
  onClose,
}: ConfirmationDialogProps) {
  const [confirmInput, setConfirmInput] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) setConfirmInput('');
  }, [open]);

  const confirmDisabled =
    loading || (requireConfirmText ? confirmInput.trim() !== requireConfirmText : false);

  return (
    <Modal
      open={open}
      title={title}
      onClose={loading ? () => {} : onClose}
      maxWidth="max-w-md"
      initialFocusRef={requireConfirmText ? undefined : cancelRef}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="outline"
            size="md"
            disabled={loading}
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'primary'}
            size="md"
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-fg-secondary leading-relaxed">{description}</p>
        {requireConfirmText && (
          <Input
            label={`Type "${requireConfirmText}" to confirm`}
            value={confirmInput}
            onChange={(e) => setConfirmInput(e.target.value)}
            placeholder={requireConfirmText}
            mono
            autoComplete="off"
          />
        )}
      </div>
    </Modal>
  );
}

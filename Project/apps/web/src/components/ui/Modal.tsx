import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { registerOpenModal } from './modalState';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  full: 'max-w-[1160px] h-[100dvh] sm:h-[min(90dvh,780px)] rounded-none sm:rounded-xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  titleId?: string;
  headerExtra?: ReactNode;
  size?: ModalSize;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
  closeLabel?: string;
  closeTestId?: string;
  testId?: string;
  panelClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  titleId,
  headerExtra,
  size = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
  showCloseButton = true,
  closeLabel = 'Close',
  closeTestId,
  testId,
  panelClassName = '',
  bodyClassName = 'p-4 sm:p-5',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    return registerOpenModal();
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeOnEscape, onClose]);

  if (!open) return null;

  const isFull = size === 'full';

  return (
    <div
      data-testid={testId}
      className={`fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center ${
        isFull ? 'p-0 sm:p-4' : 'p-3 sm:p-4'
      }`}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${SIZE_CLASSES[size]} ${
          isFull ? '' : 'rounded-xl max-h-[88dvh]'
        } bg-surface-card text-stone-900 dark:text-stone-100 border border-line-strong shadow-2xl flex flex-col overflow-hidden ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title !== undefined || headerExtra !== undefined || showCloseButton) && (
          <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-line-subtle">
            <div className="min-w-0 flex-1 flex items-center gap-2">
              {title !== undefined && (
                <h2
                  id={titleId}
                  className="text-sm sm:text-base font-semibold tracking-tight truncate"
                >
                  {title}
                </h2>
              )}
              {headerExtra}
            </div>
            {showCloseButton && (
              <button
                type="button"
                data-testid={closeTestId}
                onClick={onClose}
                aria-label={closeLabel}
                className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center border border-line-subtle text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName}`}>{children}</div>
      </div>
    </div>
  );
}

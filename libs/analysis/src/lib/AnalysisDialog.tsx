import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon, useT } from '@pitwall/ui';
import './comparison.css';

/** Mount on demand so closed panels never start requests or polling. */
export function AnalysisDialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className={'pair-dialog' + (wide ? ' wide' : '')}
      ref={dialog}
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            className="btn ghost"
            aria-label={t('common.dismiss')}
            onClick={onClose}
          >
            <Icon name="close" size={17} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

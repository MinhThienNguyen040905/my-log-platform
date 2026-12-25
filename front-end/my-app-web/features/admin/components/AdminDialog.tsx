'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import styles from '../styles/admin.module.css';

interface AdminDialogProps {
  variant: 'drawer' | 'modal';
  title: string;
  subtitle?: React.ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * Drawer or modal; render it only while open. Escape and the backdrop close it, Tab stays inside, and focus
 * returns to where it was. Not a native <dialog>: its top layer would cover the app's toasts.
 */
export function AdminDialog({ variant, title, subtitle, closeLabel, onClose, children }: AdminDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, []);

  // On the document, because focus can leave the dialog when the button just pressed becomes disabled.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!dialog.current?.offsetParent) return; // Hidden behind the MFA code screen.
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !dialog.current) return;
      const items = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const active = document.activeElement;
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (active !== edge && active !== dialog.current && dialog.current.contains(active)) return;
      event.preventDefault();
      (event.shiftKey ? items[items.length - 1] : items[0])?.focus();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${styles.dialog} ${styles[variant]}`}
      >
        <div className={styles.dialogHead}>
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle}
          </div>
          <button type="button" className={`${styles.button} ${styles.icon} shrink-0`} onClick={onClose} title={closeLabel} aria-label={closeLabel}>
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

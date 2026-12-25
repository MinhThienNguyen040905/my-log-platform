'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './bookshelf.module.css';

const CLOSE_MS = 200;

export type BookCover = { background: string; color: string };
/** `go` is undefined at either end of the shelf. */
export type BookTurn = { label: string; go?: () => void };

/** A book opened from a shelf. Native modal dialog: focus trap, Escape and focus return come with it. */
export function BookDialog({ bookId, label, cover, left, right, onClose, children }: {
  bookId: string; label: string; cover: BookCover; left: BookTurn; right: BookTurn; onClose: () => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [turn, setTurn] = useState<'left' | 'right' | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = overflow; };
  }, []);

  useEffect(() => {
    if (!closing) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => { dialog.current?.close(); onClose(); }, reduced ? 0 : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  const move = (direction: 'left' | 'right', go?: () => void) => {
    if (!go) return;
    setTurn(direction);
    dialog.current?.scrollTo({ top: 0 });
    go();
  };

  return <dialog ref={dialog} aria-label={label} className={`${styles.dialog} ${closing ? styles.closing : ''}`}
    onCancel={(event) => { event.preventDefault(); setClosing(true); }}
    onClick={(event) => { if (event.target === event.currentTarget) setClosing(true); }}>
    <div className={styles.cover} style={cover}>
      <div className={styles.tools}>
        <div>
          <button type="button" disabled={!left.go} onClick={() => move('left', left.go)}>{left.label}</button>
          <button type="button" disabled={!right.go} onClick={() => move('right', right.go)}>{right.label}</button>
        </div>
        <button type="button" className={styles.shut} onClick={() => setClosing(true)}>{t('bookshelf.close')}</button>
      </div>
      <div className={`${styles.inside} text-[#111111]`}>
        <div key={bookId} className={turn ? styles[turn] : undefined}>{children}</div>
        <div className={styles.flap} style={cover} aria-hidden="true" />
      </div>
    </div>
  </dialog>;
}

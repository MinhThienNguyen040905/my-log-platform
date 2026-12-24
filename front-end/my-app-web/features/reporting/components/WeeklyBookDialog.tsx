'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WeeklyReportPrintView } from './WeeklyReportPrintView';
import styles from './WeeklyBookshelf.module.css';

const CLOSE_MS = 200;

/** A weekly reflection opened from the shelf. Native modal dialog: focus trap, Escape and focus return come with it. */
export function WeeklyBookDialog({ id, label, cover, onOlder, onNewer, onClose }: {
  id: string; label: string; cover: { background: string; color: string };
  /** Undefined at either end of the loaded books. */
  onOlder?: () => void; onNewer?: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [turn, setTurn] = useState<'older' | 'newer' | null>(null);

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

  const go = (direction: 'older' | 'newer', move?: () => void) => {
    if (!move) return;
    setTurn(direction);
    dialog.current?.scrollTo({ top: 0 });
    move();
  };

  return <dialog ref={dialog} aria-label={label} className={`${styles.dialog} ${closing ? styles.closing : ''}`}
    onCancel={(event) => { event.preventDefault(); setClosing(true); }}
    onClick={(event) => { if (event.target === event.currentTarget) setClosing(true); }}>
    <div className={styles.cover} style={cover}>
      <div className={styles.tools}>
        <div>
          <button type="button" disabled={!onOlder} onClick={() => go('older', onOlder)}>{t('bookshelf.older')}</button>
          <button type="button" disabled={!onNewer} onClick={() => go('newer', onNewer)}>{t('bookshelf.newer')}</button>
        </div>
        <button type="button" className={styles.shut} onClick={() => setClosing(true)}>{t('bookshelf.close')}</button>
      </div>
      <div className={`${styles.inside} text-[#111111]`}>
        <div key={id} className={turn ? styles[turn] : undefined}><WeeklyReportPrintView id={id} embedded book /></div>
        <div className={styles.flap} style={cover} aria-hidden="true" />
      </div>
    </div>
  </dialog>;
}

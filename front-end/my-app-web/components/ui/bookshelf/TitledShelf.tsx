'use client';

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookCover } from './BookDialog';
import styles from './bookshelf.module.css';

const COVER_COUNT = 6;

/** Decorative only: the first book is lime, the rest cycle. Says nothing about what is inside. */
export function titledCover(index: number, offset = 0): BookCover {
  if (index === 0) return { background: 'var(--color-primary-container)', color: '#111111' };
  const cover = ((index - 1 + offset) % COVER_COUNT) + 1;
  return { background: `var(--theme-book-${cover})`, color: `var(--theme-on-book-${cover})` };
}

/** One level of a bookcase. `children` replaces the books while there is something to say instead. */
export function TitledShelf({ id, title, action, books, coverOffset, onOpen, side, footer, children }: {
  id: string; title: string; action?: ReactNode; books: { id: string; title: string }[]; coverOffset?: number;
  onOpen: (id: string) => void; side?: ReactNode; footer?: ReactNode; children?: ReactNode;
}) {
  const { t } = useTranslation();
  return <section className={styles.level} aria-labelledby={id}>
    <div className={styles.head}><h2 id={id} className={styles.title}>{title}</h2>{action}</div>
    <div className={styles.row}>
      {books.length > 0 ? <ul className={styles.titled}>
        {books.map((book, index) => <li key={book.id}>
          <button type="button" className={styles.spine} title={book.title} aria-label={t('insightShelf.open', { title: book.title })}
            style={{ ...titledCover(index, coverOffset), height: 204 - ((index * 13) % 32) }} onClick={() => onOpen(book.id)}>
            <i /><span>{book.title}</span><i />
          </button>
        </li>)}
      </ul> : <div className={styles.message}>{children}</div>}
      {side && <div className={styles.side}>{side}</div>}
    </div>
    <div className={styles.board} />
    {footer && <div className="mt-3 text-sm">{footer}</div>}
  </section>;
}

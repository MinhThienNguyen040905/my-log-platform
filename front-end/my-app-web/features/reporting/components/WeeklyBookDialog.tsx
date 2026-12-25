'use client';

import { useTranslation } from 'react-i18next';
import { BookDialog, type BookCover } from '@/components/ui/bookshelf/BookDialog';
import { WeeklyReportPrintView } from './WeeklyReportPrintView';

/** A weekly reflection opened from the shelf. */
export function WeeklyBookDialog({ id, label, cover, onOlder, onNewer, onClose }: {
  id: string; label: string; cover: BookCover;
  /** Undefined at either end of the loaded books. */
  onOlder?: () => void; onNewer?: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  return <BookDialog bookId={id} label={label} cover={cover} onClose={onClose}
    left={{ label: t('bookshelf.older'), go: onOlder }} right={{ label: t('bookshelf.newer'), go: onNewer }}>
    <WeeklyReportPrintView id={id} embedded book />
  </BookDialog>;
}

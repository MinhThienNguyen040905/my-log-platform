'use client';

import { useEffect, useState } from 'react';
import { Smile, X } from 'lucide-react';
import { EMOJI_GROUPS, type EmojiGroupId } from '../utils/emoji-catalog';

interface EmojiPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Chèn emoji tại con trỏ của trang viết. */
  onPick: (emoji: string) => void;
}

/** Hộp chọn emoji theo nhóm cho trang viết (spec UC-08 mục 7). Chọn xong thì đóng; Esc để tắt. */
export function EmojiPickerModal({ isOpen, onClose, onPick }: EmojiPickerModalProps) {
  const [group, setGroup] = useState<EmojiGroupId>('feel');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const current = EMOJI_GROUPS.find((item) => item.id === group) ?? EMOJI_GROUPS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="emoji-picker-title"
        className="relative flex w-full max-w-md flex-col gap-4 rounded-3xl border-2 border-black bg-paper-warm p-6 shadow-neo-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-black pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-black bg-primary-container shadow-neo-sm">
              <Smile className="h-4 w-4 text-black" aria-hidden="true" />
            </div>
            <h3 id="emoji-picker-title" className="font-space text-base font-extrabold text-on-surface">Chèn emoji</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chọn emoji"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-black bg-white transition-colors hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div role="tablist" aria-label="Nhóm emoji" className="flex flex-wrap gap-2">
          {EMOJI_GROUPS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === group}
              onClick={() => setGroup(item.id)}
              className={`rounded-xl border-2 border-black px-3 py-1 font-space text-xs font-bold transition-all ${
                item.id === group ? 'bg-black text-primary-container' : 'bg-white hover:bg-paper-warm'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-label={current.label} className="grid grid-cols-6 gap-1 sm:grid-cols-8">
          {current.items.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Chèn ${emoji}`}
              onClick={() => { onPick(emoji); onClose(); }}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-black"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

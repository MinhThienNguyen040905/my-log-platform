'use client';

import { useEffect, type ReactNode } from 'react';
import { Disc3, Mail, ToyBrick, Wind, X } from 'lucide-react';
import type { AmbientPlayer } from '../../hooks/useAmbientPlayer';
import type { BreathPhase } from '../../hooks/useBreathingTimer';
import { VinylPlayer } from '../ambient-player/VinylPlayer';
import { BreathingExercise } from './BreathingExercise';
import { CalmPlayTab } from './CalmPlayTab';

export type CalmingTab = 'BREATHING' | 'MUSIC' | 'PLAY' | 'NOTES';

interface CalmingToolsPanelProps {
  tab: CalmingTab;
  onTabChange: (tab: CalmingTab) => void;
  onClose: () => void;
  breathing: { running: boolean; phase: BreathPhase; count: number; label: string };
  onStartBreathing: () => void;
  onStopBreathing: () => void;
  player: AmbientPlayer;
  /** Nội dung thẻ Lời nhắn, do trang ghép vào để journal không phụ thuộc feature keepsakes. */
  notes?: ReactNode;
}

const TABS: { id: CalmingTab; label: string; icon: typeof Wind }[] = [
  { id: 'BREATHING', label: 'Thở chậm', icon: Wind },
  { id: 'MUSIC', label: 'Nhạc dịu', icon: Disc3 },
  { id: 'PLAY', label: 'Chơi dịu', icon: ToyBrick },
  { id: 'NOTES', label: 'Lời nhắn', icon: Mail },
];

/**
 * Panel Công cụ dịu: cùng khung và cách xếp chỗ với panel Trợ lý (bottom sheet dưới 640px, panel nổi
 * bên phải tới 1279px, cột thứ hai của trang viết từ 1280px). Thở, nhạc và chơi không gọi API, không cần
 * consent; chỉ thẻ Lời nhắn tải thư của người dùng khi được mở.
 */
export function CalmingToolsPanel({
  tab, onTabChange, onClose, breathing, onStartBreathing, onStopBreathing, player, notes,
}: CalmingToolsPanelProps) {
  const tabs = notes ? TABS : TABS.filter(({ id }) => id !== 'NOTES');
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Escape trước hết thu nhỏ Chơi dịu đang mở toàn màn hình.
      if (event.key === 'Escape' && !document.querySelector('dialog:modal')) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="complementary"
      aria-label="Công cụ dịu"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-40 flex h-[min(78dvh,680px)] flex-col overflow-hidden rounded-3xl border-2 border-black bg-paper-warm shadow-neo-lg animate-in fade-in slide-in-from-bottom-4 sm:inset-x-auto sm:bottom-4 sm:left-auto sm:right-4 sm:top-20 sm:h-auto sm:w-[380px] sm:rounded-2xl sm:slide-in-from-bottom-0 xl:sticky xl:top-20 xl:bottom-auto xl:right-auto xl:z-auto xl:h-[min(760px,calc(100dvh-6rem))] xl:w-auto xl:self-start xl:shadow-neo"
    >
      <div className="flex items-center justify-between border-b border-black/15 p-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl border border-black bg-sky-100 shadow-neo-xs">
            <Wind className="h-4 w-4 text-black" />
          </span>
          <div>
            <h3 className="font-space text-xs font-extrabold leading-tight text-black">Công cụ dịu</h3>
            <p className="text-[10px] font-medium text-gray-600">Dùng ngay, không cần trò chuyện · Chạy trên máy bạn</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng công cụ dịu"
          className="rounded-lg p-1 text-gray-700 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-black"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div role="tablist" aria-label="Chọn công cụ dịu" className="flex gap-2 border-b border-black/15 p-3">
        {tabs.map(({ id, label, icon: Icon }) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`calming-tab-${id}`}
              aria-selected={selected}
              aria-controls={`calming-tabpanel-${id}`}
              onClick={() => onTabChange(id)}
              className={`inline-flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border-2 border-black px-1 py-2 font-space text-xs font-extrabold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${
                selected ? 'bg-primary-container shadow-neo-sm' : 'bg-white hover:bg-lime-100'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`calming-tabpanel-${tab}`}
        aria-labelledby={`calming-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        {tab === 'BREATHING' ? (
          <BreathingExercise
            running={breathing.running}
            phase={breathing.phase}
            count={breathing.count}
            label={breathing.running ? breathing.label : '2:00'}
            onStart={onStartBreathing}
            onStop={onStopBreathing}
          />
        ) : tab === 'MUSIC' ? (
          <VinylPlayer player={player} />
        ) : tab === 'PLAY' ? (
          <CalmPlayTab onBackToWriting={onClose} onBreathe={() => { onTabChange('BREATHING'); if (!breathing.running) onStartBreathing(); }} />
        ) : notes}
      </div>
    </div>
  );
}

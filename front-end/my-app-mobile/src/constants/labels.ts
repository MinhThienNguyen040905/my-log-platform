/**
 * Nhãn tiếng Việt và màu cho các mã backend trả về. Màu tâm trạng và sắc thái lấy theo web
 * (`my-app-web/features/dashboard/utils/spectrum.ts`); luôn hiển thị kèm nhãn chữ, không dùng màu một mình.
 */
type Labeled = { label: string; color: string };

const FALLBACK_COLOR = '#B5B3AD';

export const MOODS: Record<string, Labeled> = {
  happy: { label: 'Vui', color: '#70E000' },
  neutral: { label: 'Bình thường', color: '#FFD166' },
  sad: { label: 'Buồn', color: '#4D96FF' },
  angry: { label: 'Tức giận', color: '#FF6B6B' },
  'very-bad': { label: 'Rất tệ', color: '#BD6EFE' },
  // Mã cũ mobile từng gửi trước khi đồng bộ với web; giữ để bài cũ vẫn hiện nhãn đúng.
  calm: { label: 'Bình yên', color: '#1BAF7A' },
  anxious: { label: 'Lo lắng', color: '#EB6834' },
};

export const EMOTIONS: Record<string, Labeled> = {
  JOY: { label: 'Vui vẻ', color: '#EDA100' },
  HOPE: { label: 'Hy vọng', color: '#008300' },
  CALM: { label: 'Bình yên', color: '#1BAF7A' },
  ANXIETY: { label: 'Lo lắng', color: '#EB6834' },
  FEAR: { label: 'Sợ hãi', color: '#6250D6' },
  ANGER: { label: 'Bực bội', color: '#E34948' },
  SADNESS: { label: 'Buồn', color: '#2A78D6' },
};

export const TOPICS: Record<string, string> = {
  WORK: 'Công việc', RELATIONSHIPS: 'Các mối quan hệ', HEALTH: 'Sức khỏe',
  SLEEP: 'Giấc ngủ', SELF_CARE: 'Chăm sóc bản thân', OTHER: 'Khác',
};

export function moodInfo(code: string | null | undefined): Labeled | null {
  if (!code) return null;
  return MOODS[code] ?? { label: code, color: FALLBACK_COLOR };
}

export function emotionInfo(code: string): Labeled {
  return EMOTIONS[code] ?? { label: code, color: FALLBACK_COLOR };
}

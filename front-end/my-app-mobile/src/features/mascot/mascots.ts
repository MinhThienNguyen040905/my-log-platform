/**
 * Linh vật trang Tổng quan / Góc thấu hiểu: người dùng chọn trong hồ sơ (`mascot`), biểu cảm theo tâm trạng
 * chọn nhiều nhất 7 ngày (`GET /insights/mascot`). Cùng quy tắc với web (`features/insights/utils/mascots.ts`).
 */
export const MASCOT_IDS = ['sprout', 'cat', 'coffee', 'console'] as const;
export type MascotId = (typeof MASCOT_IDS)[number];
export type MascotChoice = MascotId | 'off';
export const DEFAULT_MASCOT: MascotId = 'sprout';

export const MASCOT_MOODS = ['happy', 'neutral', 'angry', 'sad', 'very-bad'] as const;
export type MascotMood = (typeof MASCOT_MOODS)[number] | 'idle';
export type MascotExpression = 'normal' | 'happy' | 'angry' | 'sad' | 'vsad';

export const MASCOT_NAMES: Record<MascotId, string> = { sprout: 'Mầm Xanh', cat: 'Mèo Cam', coffee: 'Ly Cà Phê', console: 'Máy Game' };
export const MOOD_WORDS: Record<MascotMood, string> = {
  happy: 'vui', neutral: 'bình thường', angry: 'tức giận', sad: 'buồn', 'very-bad': 'rất tệ', idle: 'chờ bạn viết',
};

const MESSAGES: Record<MascotMood | 'calm', (name: string) => string> = {
  happy: (name) => `${name} đang vui cùng bạn. Có điều gì dễ chịu bạn muốn giữ lại tuần này?`,
  neutral: (name) => `${name} thấy tuần của bạn khá bình lặng. Một trang viết ngắn cũng đủ để nhìn lại.`,
  angry: (name) => `${name} thấy bạn có nhiều lúc bực bội. Ghi lại điều gì khiến bạn khó chịu có thể giúp nhẹ lòng hơn.`,
  sad: (name) => `${name} ở đây cùng bạn. Buồn cũng là một cảm xúc đáng được lắng nghe.`,
  'very-bad': (name) => `${name} thấy mấy ngày qua thật nặng nề. Bạn không cần tự vượt qua một mình — thử vài nhịp thở chậm nhé.`,
  idle: (name) => `${name} đang chờ bạn. Khi bạn chọn cảm xúc trong bài viết, linh vật sẽ đổi theo.`,
  calm: (name) => `${name} ở bên bạn thật nhẹ nhàng. Nếu đang khó khăn, bạn có thể tìm đến người tin cậy hoặc nguồn hỗ trợ.`,
};
export const mascotMessage = (mood: MascotMood, calm: boolean, name: string) => (calm ? MESSAGES.calm : MESSAGES[mood])(name);

const MOOD_EXPRESSION: Record<MascotMood, MascotExpression> = {
  happy: 'happy', neutral: 'normal', angry: 'angry', sad: 'sad', 'very-bad': 'vsad', idle: 'normal',
};
/** Tuần có bài rủi ro cao (`calm`): linh vật không bao giờ hiện mặt giận. */
export function toMascotExpression(mood: MascotMood, calm: boolean): MascotExpression {
  const expression = MOOD_EXPRESSION[mood];
  return calm && expression === 'angry' ? 'normal' : expression;
}
export function toMascotChoice(value: unknown): MascotChoice {
  if (value === 'off') return 'off';
  return typeof value === 'string' && (MASCOT_IDS as readonly string[]).includes(value) ? (value as MascotId) : DEFAULT_MASCOT;
}
export function toMascotMood(code: string | null | undefined): MascotMood {
  return code && (MASCOT_MOODS as readonly string[]).includes(code) ? (code as MascotMood) : 'idle';
}

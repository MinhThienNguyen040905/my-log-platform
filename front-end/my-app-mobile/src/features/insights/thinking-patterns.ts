import { apiRequest, jsonBody } from '@/lib/api/client';

/** Consent bật nhận diện kiểu suy nghĩ (spec 06); mặc định tắt, cần thêm `AI_PROCESSING`. */
export const THINKING_PATTERNS_CONSENT = 'THINKING_PATTERNS';

export type PatternFeedback = 'CONFIRMED' | 'NOT_REALLY';
export type NotReallyReason = 'NOT_LIKE_ME' | 'DONT_WANT_TO_SEE' | 'WRONG_QUOTE';

/** Thẻ kiểu suy nghĩ: có ở ít nhất 3 bài trong 2 tuần trở lên. Không phải chẩn đoán. */
export type ThinkingPattern = {
  id: string; code: string; name: string; narrative: string; explanation: string;
  steps: string[]; quotes: { text: string; date: string }[];
  entryCount: number; weekCount: number; from: string; to: string;
  feedback: PatternFeedback | null; planGoalId: string | null; planStartedAt: string | null;
  generatedBy: 'TEMPLATE' | 'AI_ASSISTED' | string;
  /** `false` khi phần giải thích và các bước còn là bản nháp chờ người có chuyên môn duyệt. */
  contentReviewed: boolean;
};

type PatternList = { items: ThinkingPattern[] };

export async function listThinkingPatterns(): Promise<ThinkingPattern[]> {
  return ((await (await apiRequest('/patterns')).json()) as PatternList).items;
}
/** Tính lại thẻ từ tín hiệu đã lưu (20 lần/giờ, không gọi AI). */
export async function refreshThinkingPatterns(): Promise<ThinkingPattern[]> {
  return ((await (await apiRequest('/patterns:refresh', { method: 'POST' })).json()) as PatternList).items;
}
export async function sendPatternFeedback(id: string, feedback: PatternFeedback, reason?: NotReallyReason) {
  await apiRequest(`/patterns/${encodeURIComponent(id)}`, { method: 'PATCH', ...jsonBody(reason ? { feedback, reason } : { feedback }) });
}
export async function hideThinkingPattern(id: string) {
  await apiRequest(`/patterns/${encodeURIComponent(id)}`, { method: 'PATCH', ...jsonBody({ status: 'HIDDEN' }) });
}
/** Tạo mục tiêu 21 ngày và thói quen hằng ngày; gọi lại trả mục tiêu đã có. */
export async function startPatternPlan(id: string): Promise<{ goalId: string; created: boolean }> {
  return (await apiRequest(`/patterns/${encodeURIComponent(id)}:start-plan`, { method: 'POST' })).json() as Promise<{ goalId: string; created: boolean }>;
}

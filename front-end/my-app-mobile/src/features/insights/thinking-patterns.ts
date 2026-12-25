import { apiRequest, jsonBody } from '@/lib/api/client';
import { formatShortDay } from '@/lib/date';

/** Consent bật "Điều mình nhận ra về bạn" (spec 06, 15); mặc định tắt, cần thêm `AI_PROCESSING`. */
export const THINKING_PATTERNS_CONSENT = 'THINKING_PATTERNS';
/** Bản đồng ý của hành trình (spec 15 §7.3): chủ đề, cảm xúc đi kèm và kiểu suy nghĩ. */
export const JOURNEY_CONSENT_VERSION = 'jr-v1';

export type PatternFeedback = 'CONFIRMED' | 'NOT_REALLY';
export type NotReallyReason = 'NOT_LIKE_ME' | 'DONT_WANT_TO_SEE' | 'WRONG_QUOTE';
export type PatternCardType = 'THINKING' | 'EMOTION_LINK' | 'FADED';
/** `NONE`: tắt; `THINKING_ONLY`: đồng ý bản cũ (chỉ kiểu suy nghĩ); `JOURNEY`: đồng ý `jr-v1`. */
export type ConsentScope = 'NONE' | 'THINKING_ONLY' | 'JOURNEY';
export type ProgressVerdict = 'TOT_LEN' | 'CHUA_DOI' | 'CHUA_DU';

export type PatternProgress = {
  verdict: ProgressVerdict;
  before: { hits: number; total: number };
  after: { hits: number; total: number };
  final: boolean;
  checkedOn: string;
  message: string;
};

/**
 * Thẻ "Điều mình nhận ra": kiểu suy nghĩ lặp lại, chủ đề hay đi kèm lúc nặng lòng/nhẹ nhõm, hoặc điều tốt lâu rồi
 * không nhắc. Không phải chẩn đoán; câu chữ do server dựng từ template.
 */
export type ThinkingPattern = {
  id: string; type: PatternCardType; direction: 'NEG' | 'POS' | null; topicLabel: string | null;
  code: string | null; name: string; narrative: string; explanation: string | null;
  steps: string[]; quotes: { text: string; date: string }[];
  entryCount: number; weekCount: number; from: string; to: string;
  stats: { hits: number | null; total: number; baseRate: number | null; silenceDays: number | null } | null;
  progress: PatternProgress | null;
  feedback: PatternFeedback | null; planGoalId: string | null; planStartedAt: string | null;
  generatedBy: 'TEMPLATE' | 'AI_ASSISTED' | string;
  /** `false` khi phần giải thích và các bước còn là bản nháp chờ người có chuyên môn duyệt. */
  contentReviewed: boolean;
};

export type PatternList = { items: ThinkingPattern[]; consentScope: ConsentScope };

/** Kiểu suy nghĩ được viết thành câu hỏi mở, không khẳng định (spec 06 mục 6). */
export const patternTitle = (pattern: ThinkingPattern) => (pattern.type === 'THINKING' ? `Có thể bạn hay "${pattern.name}"` : pattern.name);
export const patternBasis = (pattern: ThinkingPattern) => [`${pattern.entryCount} bài`,
  ...(pattern.type === 'THINKING' ? [`${pattern.weekCount} tuần`] : []),
  `${formatShortDay(pattern.from)} – ${formatShortDay(pattern.to)}`].join(' · ');

export async function listThinkingPatterns(): Promise<PatternList> {
  return (await (await apiRequest('/patterns?scope=journey')).json()) as PatternList;
}
/** Tính lại thẻ từ tín hiệu đã lưu (20 lần/giờ, không gọi AI). */
export async function refreshThinkingPatterns(): Promise<PatternList> {
  return (await (await apiRequest('/patterns:refresh?scope=journey', { method: 'POST' })).json()) as PatternList;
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

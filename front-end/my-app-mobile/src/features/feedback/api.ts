import { apiRequest, jsonBody } from '@/lib/api/client';

/** Phản hồi của chính người dùng (`FeedbackController`, spec UC-21). */
export type Feedback = { id: string; category: string; status: string; message: string; createdAt: string };

export const FEEDBACK_CATEGORIES = [
  { value: 'IDEA', label: 'Đề xuất' },
  { value: 'BUG', label: 'Báo lỗi' },
  { value: 'OTHER', label: 'Khác' },
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]['value'];
export const FEEDBACK_MAX_LENGTH = 4000;

export const CATEGORY_LABELS: Record<string, string> = { IDEA: 'Đề xuất cải tiến', BUG: 'Báo lỗi', OTHER: 'Góp ý khác' };
export const STATUS_LABELS: Record<string, string> = {
  OPEN: 'Mới tiếp nhận', IN_PROGRESS: 'Đang xử lý', RESOLVED: 'Đã giải quyết', CLOSED: 'Đã đóng',
};

export async function submitFeedback(category: FeedbackCategory, message: string): Promise<{ id: string }> {
  return (await apiRequest('/feedback', { method: 'POST', ...jsonBody({ category, message }) })).json() as Promise<{ id: string }>;
}
/** Mới nhất trước; backend giới hạn tối đa 50. */
export async function listMyFeedback(limit = 20): Promise<Feedback[]> {
  return (await apiRequest(`/feedback?limit=${limit}`)).json() as Promise<Feedback[]>;
}

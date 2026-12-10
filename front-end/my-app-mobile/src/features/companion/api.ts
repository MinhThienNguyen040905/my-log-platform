import { apiRequest, jsonBody } from '@/lib/api/client';

/** Contract: spec/10-companion.md mục 4, spec UC-07 mục 6. Không lưu hội thoại ở máy hay máy chủ. */
export type CompanionIntent = 'OPEN' | 'FREE_TEXT' | 'TOOL_COMPLETED' | 'CLOSING';
/** `DAILY_LIMIT`: hết lượt gợi ý AI hôm nay (spec 10-companion mục 3b) — chỉ có câu báo trong `reply`. */
export type CompanionStatus = 'REPLY' | 'CONSENT_REQUIRED' | 'SAFETY_FLOW' | 'BLOCKED' | 'DAILY_LIMIT' | 'UNAVAILABLE';
/** Danh mục cố định của backend (`CompanionActionCode`); mỗi mã phải có widget đã duyệt ở client. */
export type CompanionActionCode = 'BREATHING_2MIN' | 'AMBIENT' | 'VENT_PROMPT' | 'TITLE';
export type CompanionHistoryTurn = { role: 'assistant' | 'user'; text: string };
export type CompanionHabitSuggestion = {
  type: 'LOG_EXISTING' | 'CREATE_FROM_TEMPLATE';
  habitId: string | null; localDate: string | null; targetValue: number | null; unit: string | null;
  templateCode: string | null; category: string | null; presetTitle: string | null; presetTargetValue: number | null;
  presetUnit: string | null; presetToolCode: 'BREATHING_2MIN' | 'AMBIENT' | 'VENT_PROMPT' | null; text: string;
};
export type CompanionTurnRequest = {
  intent: CompanionIntent;
  message: string;
  draft: { title: string; text: string; wordCount: number; truncated: boolean };
  context: { moodCode: string | null; stressScore: number | null; energyScore: number | null; sleepMinutes: number | null; localHour: number };
  completedTool?: CompanionActionCode;
  history: CompanionHistoryTurn[];
};
export type CompanionTurnResponse = {
  status: CompanionStatus;
  reply: string | null;
  questions: string[];
  suggestedTitle: string | null;
  immediateActions: { code: CompanionActionCode; label: string }[];
  habitSuggestion?: CompanionHabitSuggestion | null;
  chips: { label: string; intent: string }[];
  nextState: 'LISTENING' | 'CLOSING' | null;
};

/** Bài viết dùng `very-bad`, còn companion (template, gợi ý tiêu đề) dùng `very_bad`. */
export function toCompanionMood(moodCode: string | null | undefined): string | null {
  if (!moodCode) return null;
  return moodCode === 'very-bad' ? 'very_bad' : moodCode;
}

const MAX_DRAFT_CHARS = 4000;
/** Ảnh chụp bản nháp gửi kèm mỗi lượt; bài dài thì giữ phần CUỐI (như web `buildCompanionDraft`). */
export function companionDraft(title: string, plainText: string): CompanionTurnRequest['draft'] {
  const trimmed = plainText.trim();
  const truncated = trimmed.length > MAX_DRAFT_CHARS;
  return {
    title: title.slice(0, 200),
    text: truncated ? trimmed.slice(trimmed.length - MAX_DRAFT_CHARS) : trimmed,
    wordCount: trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0,
    truncated,
  };
}

export async function postCompanionTurn(request: CompanionTurnRequest): Promise<CompanionTurnResponse> {
  return (await apiRequest('/journal-writing-suggestions', { method: 'POST', ...jsonBody(request) })).json() as Promise<CompanionTurnResponse>;
}

/** Tiêu đề soạn sẵn theo tâm trạng (không dùng AI, không cần consent). */
export async function getTitleSuggestions(moodCode: string | null): Promise<string[]> {
  const mood = toCompanionMood(moodCode);
  const query = mood ? `?mood=${encodeURIComponent(mood)}` : '';
  return ((await (await apiRequest(`/companion/title-suggestions${query}`)).json()) as { titles: string[] }).titles;
}

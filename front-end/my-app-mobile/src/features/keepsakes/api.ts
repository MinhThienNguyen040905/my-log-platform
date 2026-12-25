import { ApiError, apiRequest, jsonBody } from '@/lib/api/client';

/** Contract: spec/16-keepsakes/README.md mục 4. Đường dẫn tính từ `/api/v1`. */
const ifMatch = (version: number) => ({ 'If-Match': `"${version}"` });
const read = async <T>(path: string, init?: RequestInit) => (await apiRequest(`/keepsakes/${path}`, init)).json() as Promise<T>;

/** `SEALED`: chưa đến ngày; `READY`: mở được; `OPENED`: đã mở ít nhất một lần. */
export type LetterState = 'SEALED' | 'READY' | 'OPENED';
/** Phần ngoài phong bì. Nội dung thư chỉ có trong kết quả mở hoặc sửa. */
export type LetterSummary = {
  id: string; title: string | null; openOn: string | null; state: LetterState; showDueCard: boolean;
  createdAt: string; openedAt: string | null; version: number;
};
export type LetterResult = { letter: LetterSummary; body: string | null; showSupport: boolean };
/** Trường bỏ trống thì giữ nguyên; `anytime` bỏ ngày mở. */
export type UpdateLetter = { title?: string; body?: string; openOn?: string; anytime?: boolean };
const letterPath = (id: string) => `letters/${encodeURIComponent(id)}`;

export const listLetters = async () => (await read<{ items: LetterSummary[] }>('letters')).items;
export const createLetter = (input: { title?: string; body: string; openOn: string | null }) =>
  read<LetterResult>('letters', { method: 'POST', ...jsonBody(input) });
export const openLetter = (id: string, early: boolean) =>
  read<LetterResult>(`${letterPath(id)}:open`, { method: 'POST', ...jsonBody({ early }) });
export const updateLetter = (letter: LetterSummary, input: UpdateLetter) =>
  read<LetterResult>(letterPath(letter.id), { method: 'PATCH', headers: ifMatch(letter.version), ...jsonBody(input) });
export async function deleteLetter(id: string) { await apiRequest(`/keepsakes/${letterPath(id)}`, { method: 'DELETE' }); }
export async function dismissLetterCard(id: string) {
  await apiRequest(`/keepsakes/${letterPath(id)}:dismiss-card`, { method: 'POST', ...jsonBody({}) });
}

export type KeepsakePreferences = { letterDueCard: boolean; journalWinsAvailable: boolean };
export const getPreferences = () => read<KeepsakePreferences>('preferences');
export const savePreferences = (letterDueCard: boolean) =>
  read<KeepsakePreferences>('preferences', { method: 'PUT', ...jsonBody({ letterDueCard }) });

/** `JOURNAL`: câu AI chép từ bài, người dùng chưa sửa. `journalEntryId` rỗng khi không gắn bài hoặc bài đã xóa. */
export type Win = { id: string; text: string; occurredOn: string; journalEntryId: string | null; version: number; source: 'USER' | 'JOURNAL' };
export type WinInput = { text: string; occurredOn: string; journalEntryId: string | null };

export const listWins = (cursor: string | null, limit: number) =>
  read<{ items: Win[]; nextCursor: string | null }>(`wins?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
export const createWin = (input: WinInput) => read<Win>('wins', { method: 'POST', ...jsonBody(input) });
export function updateWin(win: Win, { journalEntryId, ...rest }: WinInput) {
  // Liên kết không đổi thì không gửi: bài đó có thể vừa bị xóa.
  const link = journalEntryId === win.journalEntryId ? {} : journalEntryId ? { journalEntryId } : { unlinkEntry: true };
  return read<Win>(`wins/${encodeURIComponent(win.id)}`, { method: 'PATCH', headers: ifMatch(win.version), ...jsonBody({ ...rest, ...link }) });
}
export async function deleteWin(id: string) { await apiRequest(`/keepsakes/wins/${encodeURIComponent(id)}`, { method: 'DELETE' }); }

export type Achievement = { code: string; earnedOn: string };
export type Achievements = {
  earned: Achievement[]; newlyEarned: string[];
  summary: { firstEntryOn: string | null; writingDays: number; habitCompletions: number; wins: number };
};
/** Ghi nhận những gì đạt được từ lần trước; `newlyEarned` chỉ nêu mỗi mã một lần, nên chỉ gọi khi người dùng mở ngăn. */
export const refreshAchievements = () => read<Achievements>('achievements:refresh', { method: 'POST', ...jsonBody({}) });

/** Những gì đã ghi nhận, mới nhất trước; chỉ đọc nên không làm mất lời báo ở ngăn Thành tựu. */
export const listAchievements = async () => (await read<{ earned: Achievement[] }>('achievements')).earned;

/** `version` bằng 0 tới lần lưu đầu tiên; gửi chuỗi rỗng để xóa câu. */
export type Motivation = { text: string | null; version: number };
export const getMotivation = () => read<Motivation>('motivation');
export const saveMotivation = (text: string, version: number) =>
  read<Motivation>('motivation', { method: 'PUT', headers: ifMatch(version), ...jsonBody({ text }) });

const FAILED = 'Chưa làm được. Bạn thử lại nhé.';
export function letterError(cause: unknown): string {
  if (cause instanceof ApiError && cause.detail === 'LETTER_LIMIT_REACHED') return 'Hộp đã đủ 200 lá thư. Bạn xóa bớt một lá rồi cất tiếp nhé.';
  if (cause instanceof ApiError && cause.status === 409) return 'Lá thư đã thay đổi ở nơi khác. Bạn thử lại nhé.';
  return FAILED;
}
export function winError(cause: unknown): string {
  if (cause instanceof ApiError && cause.detail === 'WIN_LIMIT_REACHED') return 'Hộp đã đủ 1.000 điều. Bạn xóa bớt một điều rồi lưu tiếp nhé.';
  if (cause instanceof ApiError && cause.status === 409) return 'Điều này đã thay đổi ở nơi khác. Bạn thử lại nhé.';
  if (cause instanceof ApiError && cause.status === 404) return 'Mục này hoặc bài nhật ký đã gắn không còn nữa.';
  return FAILED;
}
export function motivationError(cause: unknown): string {
  return cause instanceof ApiError && cause.status === 409
    ? 'Câu này đã thay đổi ở nơi khác. Bạn bấm Lưu lần nữa để dùng bản đang viết.' : FAILED;
}

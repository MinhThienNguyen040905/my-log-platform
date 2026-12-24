import { TOPIC_GROUPS } from './topic-options';

export const KNOWLEDGE_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED'];
const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Bản nháp',
  IN_REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
  ARCHIVED: 'Lưu trữ',
};
export const knowledgeStatusLabel = (status: string) => STATUS_LABELS[status] ?? status;

export const REASON_LABELS: Record<string, string> = {
  INACCURATE_SOURCE: 'Nguồn chưa chính xác',
  POLICY_MISMATCH: 'Chưa đúng chính sách an toàn',
  OUTDATED_CONTENT: 'Nội dung đã cũ',
  RETIRED: 'Ngừng sử dụng',
};

const TOPIC_NAMES = new Map(TOPIC_GROUPS.flatMap((group) => group.topics));
/** Codes outside the list (old corpora) are shown as they are. */
export const knowledgeTopicLabel = (code: string) => TOPIC_NAMES.get(code) ?? code;

/** Query key prefix of everything the knowledge pages load. */
export const knowledgeKey = (userId: string) => ['admin', userId, 'knowledge'];

// Rendered inside the admin shell, which provides the --admin-* variables.
export const CARD = 'flex min-w-0 flex-col gap-4 rounded-[22px] bg-white p-5 text-sm shadow-[var(--admin-shadow)]';
export const FIELD = 'flex min-w-0 flex-col gap-1 text-sm font-semibold';
export const INPUT = 'w-full min-h-11 rounded-[14px] border border-[var(--admin-edge)] bg-white px-3.5 py-2 text-base font-normal';
export const BUTTON = 'inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-full px-4 py-1.5 font-space text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const ERROR = 'rounded-2xl bg-[var(--admin-danger-bg)] px-4 py-3 text-sm text-[var(--admin-danger)]';

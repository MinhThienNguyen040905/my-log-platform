/** Vietnamese labels for codes the backend returns. An unknown code (added later) is shown as is. */
const label = (labels: Record<string, string>) => (code: string) => labels[code] ?? code;

/** `users.status` (V2). */
export const accountStatusLabel = label({
  ACTIVE: 'Hoạt động',
  SUSPENDED: 'Đình chỉ',
  PENDING: 'Chờ xác minh',
  DELETION_PENDING: 'Đang xóa',
  DELETED: 'Đã xóa',
});

/** `ai_jobs.status` (V8). */
export const jobStatusLabel = label({
  PENDING: 'Đang chờ',
  RETRY_WAIT: 'Chờ thử lại',
  PROCESSING: 'Đang chạy',
  SUCCEEDED: 'Hoàn tất',
  FAILED: 'Bị từ chối',
  DEAD: 'Thất bại',
});

export const jobTypeLabel = label({
  JOURNAL_ANALYSIS: 'Phân tích nhật ký',
  JOURNEY_NIGHTLY: 'Hành trình ban đêm',
});

export const jobErrorLabel = label({
  PROVIDER_UNAVAILABLE: 'Dịch vụ AI không phản hồi',
  INVALID_OUTPUT: 'Kết quả AI sai định dạng',
  CONSENT_REQUIRED: 'Người dùng chưa đồng ý xử lý AI',
  POLICY_BLOCKED: 'Bị quy tắc an toàn chặn',
});

/** `ai_usage_records.operation`. */
export const aiOperationLabel = label({
  JOURNAL_ANALYSIS: 'Phân tích nhật ký',
  COMPANION_TURN: 'Gợi ý viết',
  INSIGHT_NARRATIVE: 'Diễn giải insight',
  PATTERN_EXTRACTION: 'Kiểu suy nghĩ',
  TOPIC_GROUPING: 'Gom chủ đề',
  TOPIC_MERGE: 'Gộp chủ đề',
  FADED_CHECK: 'Kiểm tra chủ đề đã phai',
});

export const feedbackStatusLabel = label({
  OPEN: 'Mới',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã giải quyết',
  CLOSED: 'Đã đóng',
});

/** Statuses an admin can set (UC-26), in handling order. */
export const FEEDBACK_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

export const feedbackCategoryLabel = label({
  BUG: 'Báo lỗi',
  IDEA: 'Đề xuất cải tiến',
  OTHER: 'Góp ý khác',
});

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

/** Work other than AI jobs, as `GET /admin/system-jobs` returns it (UC-25). */
export const systemJobTypeLabel = label({
  EXPORT: 'Xuất dữ liệu',
  REPORT: 'Báo cáo',
  DELETION: 'Xóa tài khoản',
  OUTBOX: 'Xử lý sau khi lưu bài',
  ASSET_FILE: 'Xóa tệp ảnh',
});

export const systemJobStateLabel = label({
  SCHEDULED: 'Đã hẹn giờ',
  WAITING: 'Đang chờ',
  RUNNING: 'Đang chạy',
  RETRYING: 'Chờ thử lại',
  STUCK: 'Bị kẹt',
  FAILED: 'Thất bại',
  DONE: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
});

export const systemJobErrorLabel = label({
  RETRYABLE: 'Tạo tệp bị lỗi, hệ thống sẽ thử lại',
  EXPORT_FAILED: 'Không tạo được tệp',
  GENERATION_FAILED: 'Không tạo được báo cáo',
  CLEANUP_RETRY: 'Chưa dọn hết dữ liệu hoặc ảnh',
  DELETION_STUCK: 'Đã thử xóa nhiều lần chưa xong, hệ thống vẫn thử lại mỗi ngày',
  STORAGE_FAILED: 'Kho lưu ảnh chưa xóa được tệp',
  DISPATCH_FAILED: 'Không chuyển được việc sang bước sau',
  POLICY_NOT_READY: 'Chưa có quy tắc an toàn được duyệt',
});

/** Admin actions on an account in `audit_logs`. */
export const adminActionLabel = label({
  USER_SUSPENDED: 'Đình chỉ tài khoản',
  USER_RESTORED: 'Khôi phục tài khoản',
  USER_PLAN_SET_PRO: 'Đổi sang gói Pro',
  USER_PLAN_SET_FREE: 'Đổi sang gói Free',
  USER_USAGE_READ: 'Xem mức sử dụng',
  USER_LOOKED_UP: 'Tìm bằng email',
});

/** Reason codes the web offers (UC-24 §7, UC-30); the backend checks only their format. */
export const reasonLabel = label({
  SECURITY_VIOLATION: 'Vi phạm chính sách bảo mật',
  SUSPICIOUS_LOGIN_BURST: 'Đăng nhập dồn dập bất thường',
  USER_ACCOUNT_LOCKED_REQUEST: 'Người dùng yêu cầu khóa',
  MALICIOUS_INPUT_PATTERN: 'Gửi dữ liệu bất thường',
  APPEAL_APPROVED: 'Chấp thuận khiếu nại của người dùng',
  VERIFICATION_COMPLETED: 'Đã xác minh tài khoản',
  MISTAKEN_SUSPENSION_RESOLVED: 'Đình chỉ nhầm',
  PROMOTION: 'Khuyến mãi',
  SUPPORT_COMPENSATION: 'Bù đắp từ hỗ trợ',
  BETA_TESTER: 'Người dùng thử nghiệm',
  MANUAL_PAYMENT: 'Đã thanh toán ngoài hệ thống',
  PLAN_ENDED: 'Hết thời gian Pro',
  MISTAKEN_GRANT: 'Cấp nhầm',
  USER_REQUEST: 'Người dùng yêu cầu',
});

/** `ai_usage_records.operation`. */
export const aiOperationLabel = label({
  JOURNAL_ANALYSIS: 'Phân tích nhật ký',
  COMPANION_TURN: 'Gợi ý viết',
  INSIGHT_NARRATIVE: 'Diễn giải insight',
  PATTERN_EXTRACTION: 'Kiểu suy nghĩ',
  SMALL_WIN_READING: 'Tiến bộ nhỏ từ nhật ký',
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

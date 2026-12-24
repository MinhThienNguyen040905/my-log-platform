import type { ClassifierCheck, SafetyStatus } from '../api/safety-policy-api';

/** Reasons offered for stopping a policy; the backend checks only their format. */
export const POLICY_RETIRE_REASONS: Record<string, string> = {
  SAFETY_INCIDENT: 'Sự cố an toàn',
  MODEL_CHANGED: 'Đổi model',
  THRESHOLD_CHANGED: 'Đổi ngưỡng',
};

export const POLICY_STATUS_LABELS: Record<string, string> = { DRAFT: 'Bản nháp', APPROVED: 'Đang dùng', RETIRED: 'Đã rút' };

/** Why AI may or may not run. */
export const POLICY_STATE_TEXT: Record<SafetyStatus['policyState'], string> = {
  ACTIVE: 'Policy đang có hiệu lực. AI được xử lý bài rủi ro thấp khi model đang chạy đúng phiên bản đã duyệt.',
  NONE: 'AI đang bị chặn vì chưa có policy nào có hiệu lực.',
  RULE_MISMATCH: 'AI đang bị chặn vì luật an toàn đã đổi sau khi duyệt policy. Cần duyệt một policy mới.',
  APPROVER_MISSING: 'AI đang bị chặn vì tài khoản đã duyệt policy không còn. Cần duyệt một policy mới.',
};

export const CLASSIFIER_STATE_TEXT: Record<ClassifierCheck['state'], string> = {
  READY: 'Classifier đang chạy.',
  NOT_CONFIGURED: 'Classifier chưa được cấu hình, nên chưa tạo hay duyệt policy được.',
  UNAVAILABLE: 'Classifier không phản hồi, nên chưa tạo hay duyệt policy được.',
  NOT_ALLOWED: 'Đang chạy bản giả lập dùng khi phát triển, không duyệt policy cho bản này được.',
};

export const safetyPolicyHref = (id: string) => `/admin/safety?policy=${id}`;
/** Vietnamese decimal comma, as many decimals as were entered. */
export const confidenceText = (value: number | null) => value?.toLocaleString('vi-VN', { maximumFractionDigits: 5 }) ?? 'Không rõ';

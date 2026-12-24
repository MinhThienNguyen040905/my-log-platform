import type { AdminSafetyResource } from '../api/safety-api';

export const SAFETY_RESOURCE_TYPES: Record<string, string> = {
  EMERGENCY: 'Khẩn cấp',
  HOTLINE: 'Đường dây hỗ trợ',
  ORGANIZATION: 'Cơ sở, tổ chức',
  WEBSITE: 'Trang web',
};
export const safetyResourceTypeLabel = (type: string) => SAFETY_RESOURCE_TYPES[type] ?? type;

/** Reasons offered for taking an approved resource down; the backend checks only their format. */
export const SAFETY_RETIRE_REASONS: Record<string, string> = {
  INCORRECT_CONTACT: 'Thông tin liên hệ sai',
  SERVICE_CLOSED: 'Dịch vụ đã ngừng',
  NO_LONGER_SUITABLE: 'Không còn phù hợp',
};

/** An approved contact was not checked against its official page for too long. */
export const needsRecheck = (resource: AdminSafetyResource) =>
  resource.status === 'APPROVED' && (!resource.verifyDueAt || Date.parse(resource.verifyDueAt) <= Date.now());

export const safetyResourceHref = (id: string) => `/admin/safety?item=${id}`;

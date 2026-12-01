import { ApiError, apiRequest, jsonBody } from '@/lib/api/client';

/** Contract: spec/04-checkin.md UC-12 mục 6. Mỗi người dùng tối đa một check-in cho mỗi `localDate`. */
export type CheckinActivity = { code: string; durationMinutes: number | null; intensity: 'LOW' | 'MODERATE' | 'HIGH' | null };
export type Checkin = {
  id: string; localDate: string; timezone: string; moodCode: string | null; moodScore: number | null;
  stressScore: number | null; energyScore: number | null; sleepMinutes: number | null; note: string | null;
  activities: CheckinActivity[]; version: number;
};
/** `PUT` thay toàn bộ các trường (trừ `activities`): trường không gửi sẽ thành `null`, nên luôn gửi đủ. */
export type CheckinInput = {
  timezone: string; moodCode: string | null; stressScore: number; energyScore: number; sleepMinutes: number;
  note: string | null; activities: CheckinActivity[];
};

/** Check-in của một ngày, hoặc `null` khi ngày đó chưa có (`404`). */
export async function getCheckin(localDate: string): Promise<Checkin | null> {
  try {
    return (await apiRequest(`/check-ins/${encodeURIComponent(localDate)}`)).json() as Promise<Checkin>;
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) return null;
    throw cause;
  }
}

export async function saveCheckin(localDate: string, input: CheckinInput): Promise<Checkin> {
  return (await apiRequest(`/check-ins/${encodeURIComponent(localDate)}`, { method: 'PUT', ...jsonBody(input) })).json() as Promise<Checkin>;
}

import { apiRequest } from '@/lib/api/client';

/** Tâm trạng chọn nhiều nhất trong 7 ngày địa phương gần nhất (spec UC-15). */
export type MascotMoodSummary = {
  mood: string | null; moodCount: number; entryCount: number; from: string; to: string;
  /** Có bài rủi ro cao trong 7 ngày: linh vật giữ vẻ nhẹ nhàng. */
  calm: boolean;
};

export async function getMascotMood(): Promise<MascotMoodSummary> {
  return (await apiRequest('/insights/mascot')).json() as Promise<MascotMoodSummary>;
}

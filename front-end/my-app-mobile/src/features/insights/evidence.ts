import type { Evidence, Insight } from '@/features/overview/api';

/** Góc nhìn 30 ngày đến từ các bộ phát hiện mẫu hình; loại khác là góc nhìn cũ của báo cáo. Giống web. */
export function isPatternInsight(insight: Insight): boolean {
  return (insight.algorithmVersion ?? '').startsWith('pattern-');
}

export type EvidenceBar = { date: string; value: number; ratio: number };
export type EvidenceSummary =
  | { kind: 'bars'; metric: string; max: number; bars: EvidenceBar[] }
  | { kind: 'share'; metric: string; present: number; total: number };

/**
 * Căn cứ rút gọn để vẽ, cùng quy tắc `summarizeEvidence` của web: tỉ lệ bài có một cảm xúc/chủ đề, hoặc các giá trị
 * theo ngày gần nhất của chỉ số chính (điểm thang 10, giấc ngủ đổi sang giờ).
 */
export function summarizeEvidence(evidence: Evidence[] | undefined, limit = 14): EvidenceSummary | null {
  if (!evidence?.length) return null;
  const shared = evidence.filter((e) => e.metric.startsWith('EMOTION_') || e.metric.startsWith('TOPIC_'));
  if (shared.length) return { kind: 'share', metric: shared[0].metric, present: shared.filter((e) => e.value > 0).length, total: shared.length };
  const metric = evidence.some((e) => e.metric === 'STRESS_SCORE') ? 'STRESS_SCORE'
    : evidence.some((e) => e.metric === 'MOOD_SCORE') ? 'MOOD_SCORE' : evidence[0].metric;
  const sleep = metric === 'SLEEP_MINUTES';
  const points = evidence.filter((e) => e.metric === metric)
    .map((e) => ({ date: e.date, value: sleep ? Math.round((e.value / 60) * 10) / 10 : e.value }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-limit);
  const max = sleep ? Math.max(10, ...points.map((p) => p.value)) : 10;
  return { kind: 'bars', metric, max, bars: points.map((p) => ({ ...p, ratio: Math.max(0.04, Math.min(1, p.value / max)) })) };
}

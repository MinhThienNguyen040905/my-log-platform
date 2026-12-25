import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, PaperCard, SegmentedControl } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { formatShortDay, parseLocalDate, toLocalDate } from '@/lib/date';
import { MoodStressChart, type TrendView } from '@/features/overview/mood-stress-chart';
import type { Report } from '@/features/overview/api';
import { codeChanges, compareMetric, formatScore, highlightDays, metricNumber, type Trend } from './report-summary';

const EMOTIONS: Record<string, string> = { JOY: 'Vui vẻ', CALM: 'Bình yên', HOPE: 'Hy vọng', SADNESS: 'Buồn', ANXIETY: 'Lo lắng',
  ANGER: 'Bực bội', FEAR: 'Sợ hãi' };
const TOPICS: Record<string, string> = { WORK: 'Công việc', RELATIONSHIPS: 'Các mối quan hệ', HEALTH: 'Sức khỏe', SLEEP: 'Giấc ngủ',
  SELF_CARE: 'Chăm sóc bản thân', OTHER: 'Khác' };

/** Thân một báo cáo đã sẵn sàng: tóm tắt, so với kỳ trước, ngày nổi bật, sắc thái, chủ đề. Giống `ReportDetailContent` của web. */
export function ReportContent({ report }: { report: Report }) {
  const monthly = report.type === 'MONTHLY';
  return <View style={styles.stack}>
    {report.narrative ? <PaperCard style={styles.card}>
      <AppText style={styles.serif}>{report.narrative}</AppText>
      {report.generatedBy === 'AI_ASSISTED' ? <AppText variant="caption">Lời tóm tắt được AI diễn đạt lại từ các số liệu bên dưới.</AppText> : null}
    </PaperCard> : null}

    <AppText variant="hand" accessibilityRole="header">{monthly ? 'Tháng của bạn' : 'Tuần của bạn'}</AppText>
    <View style={styles.grid}>
      <Metric report={report} label="Tâm trạng TB" metricKey="averageMood" suffix="/10" goodWhen="up" monthly={monthly} />
      <Metric report={report} label="Áp lực TB" metricKey="averageStress" suffix="/10" goodWhen="down" monthly={monthly} />
      <Metric report={report} label="Năng lượng TB" metricKey="averageEnergy" suffix="/10" goodWhen="up" monthly={monthly} />
      <Metric report={report} label="Giấc ngủ TB" metricKey="averageSleepMinutes" suffix=" giờ" goodWhen="up" monthly={monthly}
        threshold={15} divisor={60} />
    </View>
    <AppText variant="caption">Viết nhật ký {metricNumber(report, 'journalDays')}/{metricNumber(report, 'periodDays')} ngày · chuỗi dài
      nhất {metricNumber(report, 'longestJournalStreak')} ngày</AppText>

    <Highlights report={report} />
    <Codes report={report} metricsKey="topEmotions" title="Sắc thái trong bài viết" labels={EMOTIONS} monthly={monthly} />
    <Codes report={report} metricsKey="topTopics" title="Chủ đề bạn viết" labels={TOPICS} monthly={monthly} />
    <ReportChart report={report} />
    <AppText variant="caption">Các chỉ số mô tả dữ liệu đã ghi nhận; không dùng để chẩn đoán.</AppText>
  </View>;
}

function ReportChart({ report }: { report: Report }) {
  const [view, setView] = useState<TrendView>('both');
  const evidence = report.evidence ?? [];
  if (!evidence.some((item) => item.metric === 'MOOD_SCORE' || item.metric === 'STRESS_SCORE')) return null;
  const days = [];
  for (const date = parseLocalDate(report.from), end = parseLocalDate(report.to); date <= end; date.setDate(date.getDate() + 1)) {
    const day = toLocalDate(date);
    days.push({ date: day, moodScore: evidence.find((item) => item.date === day && item.metric === 'MOOD_SCORE')?.value ?? null,
      stressScore: evidence.find((item) => item.date === day && item.metric === 'STRESS_SCORE')?.value ?? null });
  }
  return <PaperCard style={styles.card}>
    <AppText variant="hand" accessibilityRole="header">Xu hướng trong kỳ</AppText>
    <SegmentedControl accessibilityLabel="Chuỗi trong báo cáo" value={view} onChange={setView}
      options={[{ value: 'mood', label: 'Tâm trạng' }, { value: 'stress', label: 'Áp lực' }, { value: 'both', label: 'Cả hai' }]} />
    <MoodStressChart days={days} view={view} />
  </PaperCard>;
}

function TrendIcon({ trend, good }: { trend: Trend; good: boolean }) {
  const name = trend === 'up' ? 'arrow-up' : trend === 'down' ? 'arrow-down' : 'arrow-forward';
  const color = trend === 'same' ? Palette.secondary : good ? '#2E7D32' : '#B26A00';
  return <Ionicons name={name} size={14} color={color} />;
}

function Metric({ report, label, metricKey, suffix, goodWhen, monthly, threshold, divisor = 1 }: {
  report: Report; label: string; metricKey: string; suffix: string; goodWhen: 'up' | 'down'; monthly: boolean; threshold?: number; divisor?: number;
}) {
  const c = compareMetric(report, metricKey, threshold);
  const shown = (value: number | null) => formatScore(value === null ? null : value / divisor);
  return <View style={styles.metric} accessible>
    <AppText variant="caption">{label}</AppText>
    <AppText variant="heading">{c.current === null ? 'Chưa có dữ liệu' : `${shown(c.current)}${suffix}`}</AppText>
    {c.trend ? <View style={styles.trend}>
      <TrendIcon trend={c.trend} good={c.trend === goodWhen} />
      <AppText variant="caption">{c.trend === 'same'
        ? (monthly ? 'gần như tháng trước' : 'gần như tuần trước')
        : `${monthly ? 'tháng trước' : 'tuần trước'} ${shown(c.previous)}`}</AppText>
    </View> : null}
  </View>;
}

function Highlights({ report }: { report: Report }) {
  const days = highlightDays(report);
  if (!days.length) return null;
  return <View style={styles.stack}>
    <AppText variant="hand" accessibilityRole="header">Ngày nổi bật</AppText>
    {days.map((day) => <PaperCard key={day.kind} style={styles.card}>
      <View style={styles.trend}>
        <Ionicons name={day.kind === 'best' ? 'happy-outline' : 'rainy-outline'} size={16} color={Palette.ink} />
        <AppText variant="eyebrow">{day.kind === 'best' ? 'Ngày dễ chịu nhất' : 'Ngày nặng nề nhất'}</AppText>
      </View>
      <AppText style={styles.bold}>{formatShortDay(day.date)} · tâm trạng {formatScore(day.mood)}/10</AppText>
      {day.entryId ? <Pressable accessibilityRole="link" hitSlop={8} style={styles.link}
        onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: day.entryId! } })}>
        <AppText style={styles.underline}>{day.title ? `Mở bài "${day.title}"` : 'Mở bài viết hôm đó'}</AppText>
      </Pressable> : null}
    </PaperCard>)}
  </View>;
}

function Codes({ report, metricsKey, title, labels, monthly }: {
  report: Report; metricsKey: 'topEmotions' | 'topTopics'; title: string; labels: Record<string, string>; monthly: boolean;
}) {
  const items = codeChanges(report, metricsKey);
  if (!items.length) return null;
  return <View style={styles.stack}>
    <AppText variant="hand" accessibilityRole="header">{title}</AppText>
    <View style={styles.wrap}>
      {items.map((item) => <View key={item.code} style={styles.code}>
        <AppText><AppText style={styles.bold}>{labels[item.code] ?? item.code}</AppText> × {item.count}</AppText>
        <AppText variant="caption">({monthly ? 'tháng trước' : 'tuần trước'}: {item.previousCount})</AppText>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  card: { gap: Spacing.one, marginRight: 4 },
  serif: { fontSize: 17, lineHeight: 27 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  metric: { flexBasis: '47%', flexGrow: 1, gap: 2, borderWidth: 1.5, borderColor: Palette.ink, borderRadius: 12,
    backgroundColor: Palette.surface, padding: Spacing.two + 4 },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bold: { fontWeight: '800' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  underline: { textDecorationLine: 'underline' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  code: { borderWidth: 1.5, borderColor: Palette.ink, borderRadius: 12, backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.two + 4, paddingVertical: Spacing.two },
});

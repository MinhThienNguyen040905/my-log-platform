import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { AppButton, AppText, Chip, PaperCard } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import { hideInsight, listInsights, refreshInsights, type Insight } from '@/features/overview/api';
import { isPatternInsight, summarizeEvidence } from './evidence';

const TYPES: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  WEEKDAY_PATTERN: { label: 'Nhịp trong tuần', icon: 'calendar-outline' },
  MOOD_TREND_SHIFT: { label: 'Xu hướng gần đây', icon: 'trending-up' },
  EMOTION_TOPIC_COOCCURRENCE: { label: 'Sắc thái theo chủ đề', icon: 'pulse' },
  TAG_MOOD_ASSOCIATION: { label: 'Thẻ và tâm trạng', icon: 'pricetag-outline' },
  ACTIVITY_MOOD_ASSOCIATION: { label: 'Hoạt động và tâm trạng', icon: 'walk-outline' },
  SLEEP_MOOD_ASSOCIATION: { label: 'Giấc ngủ và tâm trạng', icon: 'moon-outline' },
  EXCEPTION_DAYS: { label: 'Những ngày khác thường', icon: 'bulb-outline' },
  CONDITION_SHIFT: { label: 'Thay đổi so với tháng trước', icon: 'swap-horizontal' },
  TOPIC_SHIFT: { label: 'Điều bạn hay viết', icon: 'chatbox-ellipses-outline' },
  RECOVERY_SHIFT: { label: 'Lấy lại nhịp', icon: 'sunny-outline' },
};
const METRICS: Record<string, string> = {
  MOOD_SCORE: 'Điểm tâm trạng theo ngày (1–10)', STRESS_SCORE: 'Điểm căng thẳng theo ngày (1–10)', SLEEP_MINUTES: 'Số giờ ngủ',
};
/** Cảm xúc, thẻ, chủ đề đếm theo bài; các loại khác đếm theo ngày có dữ liệu. */
const COUNTS_ENTRIES = new Set(['EMOTION_TOPIC_COOCCURRENCE', 'TAG_MOOD_ASSOCIATION', 'TOPIC_SHIFT']);

/** "Nhịp của bạn trong 30 ngày" ở Tổng quan (spec UC-15): luôn tính 30 ngày; có làm mới, căn cứ và ẩn. */
export function PatternInsightsSection() {
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setInsights((await listInsights()).items.filter(isPatternInsight)); setError(null); }
    catch { setError('Chưa tải được nhịp 30 ngày, bạn thử lại nhé.'); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const refresh = async () => {
    setRefreshing(true); setError(null);
    try { await refreshInsights(); await load(); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : 'Chưa làm mới được, bạn thử lại sau ít phút nhé.'); }
    finally { setRefreshing(false); }
  };
  return <View style={styles.section}>
    <View style={styles.header}>
      <AppText variant="hand" accessibilityRole="header" style={styles.flex}>Nhịp của bạn trong 30 ngày</AppText>
      <AppButton title={refreshing ? 'Đang tính…' : 'Làm mới'} variant="secondary" style={styles.small} disabled={refreshing}
        onPress={() => void refresh()} />
    </View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {!insights && !error ? <AppText variant="caption">Đang tải…</AppText> : null}
    {insights?.length === 0 ? <AppText variant="caption">Chưa thấy nhịp nào đủ rõ. Viết và check-in thêm vài ngày rồi bấm Làm mới nhé.</AppText> : null}
    {insights?.map((insight) => <InsightCard key={insight.id} insight={insight} onHidden={() => void load()} />)}
    {insights?.length ? <AppText variant="caption">Đây là quan sát từ dữ liệu để bạn suy ngẫm, không phải kết luận tuyệt đối hay chẩn đoán.</AppText> : null}
  </View>;
}

function InsightCard({ insight, onHidden }: { insight: Insight; onHidden: () => void }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const type = TYPES[insight.type] ?? { label: 'Nhận định', icon: 'layers-outline' as const };
  const hide = async () => {
    setBusy(true); setError(null);
    try { await hideInsight(insight.id); onHidden(); } catch { setError('Chưa ẩn được, bạn thử lại nhé.'); } finally { setBusy(false); }
  };
  return <PaperCard style={styles.card}>
    <View style={styles.header}>
      <Ionicons name={type.icon} size={18} color={Palette.ink} />
      <AppText variant="heading" style={styles.flex}>{type.label}</AppText>
      {insight.generatedBy === 'AI_ASSISTED' ? <Chip label="AI diễn đạt lại"
        accessibilityLabel="AI diễn đạt lại: số liệu do MyLog tính, AI chỉ viết lại câu chữ" /> : null}
    </View>
    <AppText>{insight.narrative}</AppText>
    <AppText variant="caption">
      {COUNTS_ENTRIES.has(insight.type) ? `Dựa trên ${insight.sampleSize} bài viết` : `Dựa trên ${insight.sampleSize} ngày có dữ liệu`}
      {' · '}{formatShortDay(insight.from)} – {formatShortDay(insight.to)}</AppText>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showEvidence }} hitSlop={8} style={styles.link}
        onPress={() => setShowEvidence((value) => !value)}>
        <Ionicons name="bar-chart-outline" size={14} color={Palette.ink} />
        <AppText variant="caption" style={styles.underline}>{showEvidence ? 'Ẩn căn cứ' : 'Xem căn cứ'}</AppText>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} style={styles.link} onPress={() => void hide()}>
        <Ionicons name="eye-off-outline" size={14} color={Palette.ink} />
        <AppText variant="caption" style={styles.underline}>Ẩn nhận định này</AppText>
      </Pressable>
    </View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {showEvidence ? <EvidenceChart insight={insight} /> : null}
  </PaperCard>;
}

const CHART_HEIGHT = 80;

/** Cột giá trị theo ngày (vẽ bằng SVG) hoặc một câu tỉ lệ, cùng quy tắc với web. */
function EvidenceChart({ insight }: { insight: Insight }) {
  const [width, setWidth] = useState(0);
  const summary = summarizeEvidence(insight.evidence);
  if (!summary) return <AppText variant="caption">Chưa có căn cứ để hiển thị.</AppText>;
  if (summary.kind === 'share') {
    return <View style={styles.evidence}><AppText variant="caption">
      {summary.metric.startsWith('TOPIC_')
        ? `Chủ đề này có trong ${summary.present}/${summary.total} bài 30 ngày gần nhất.`
        : `Sắc thái này có trong ${summary.present}/${summary.total} bài thuộc chủ đề.`}
    </AppText></View>;
  }
  const gap = 4;
  // Chừa nửa nét viền ở hai mép để cột đầu và cuối không bị cắt.
  const inset = 1;
  const barWidth = summary.bars.length
    ? Math.max(2, (width - inset * 2 - gap * (summary.bars.length - 1)) / summary.bars.length) : 0;
  const label = summary.bars.map((bar) => `${formatShortDay(bar.date)}: ${bar.value.toString().replace('.', ',')}`).join(', ');
  return <View style={styles.evidence}>
    <AppText variant="eyebrow">{METRICS[summary.metric] ?? summary.metric}</AppText>
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width ? <Svg width={width} height={CHART_HEIGHT}>
        {summary.bars.map((bar, index) => {
          const height = Math.max(2, bar.ratio * (CHART_HEIGHT - inset * 2));
          return <Rect key={bar.date} x={inset + index * (barWidth + gap)} y={CHART_HEIGHT - inset - height} width={barWidth} height={height}
            rx={3} fill={Palette.accent} stroke={Palette.ink} strokeWidth={1} />;
        })}
      </Svg> : <View style={{ height: CHART_HEIGHT }} />}
    </View>
    <View style={styles.axis}>
      <AppText variant="caption">{summary.bars[0] ? formatShortDay(summary.bars[0].date) : ''}</AppText>
      <AppText variant="caption">{summary.bars.length ? formatShortDay(summary.bars[summary.bars.length - 1].date) : ''}</AppText>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  card: { gap: Spacing.two, marginRight: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  // Android đo chữ trong hàng có `gap` hẹp hơn thực tế và cắt mất từ cuối: dùng margin thay cho gap, không cho chữ co.
  underline: { textDecorationLine: 'underline', flexShrink: 0, marginLeft: 4, paddingRight: 2 },
  evidence: { gap: Spacing.two, borderWidth: 1.5, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface, padding: Spacing.three },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  error: { color: Palette.danger },
});

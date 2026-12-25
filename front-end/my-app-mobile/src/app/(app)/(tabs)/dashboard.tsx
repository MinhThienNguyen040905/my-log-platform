import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Screen, TAB_EDGES } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { CheckinActions } from '@/features/checkin/checkin-actions';
import { todayIn } from '@/features/checkin/labels';
import { PatternInsightsSection } from '@/features/insights/pattern-insights-section';
import { WeeklyShelf } from '@/features/insights/weekly-shelf';
import { DueLetterCard } from '@/features/keepsakes/due-letter-card';
import { MascotPanel } from '@/features/mascot/mascot-panel';
import { toMascotChoice } from '@/features/mascot/mascots';
import { getDashboard, type Dashboard } from '@/features/overview/api';
import { hasData, OverviewData, type Range } from '@/features/overview/overview-data';
import { RecentMemories } from '@/features/overview/recent-memories';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { formatDay } from '@/lib/date';

/** Tổng quan (spec UC-15): kệ sách tuần, số liệu theo khoảng, nhịp 30 ngày, bài gần đây và hỗ trợ. */
export default function DashboardScreen() {
  const { profile } = useProtectedProfile();
  const userId = profile?.userId;
  const timezone = profile?.timezone || 'Asia/Ho_Chi_Minh';
  const params = useLocalSearchParams<{ range?: string }>();
  const range: Range = params.range === '7d' || params.range === '90d' ? params.range : '30d';
  const [data, setData] = useState<Dashboard | null>(null);
  /** 90 ngày: đếm ngày viết cho kệ sách và so với kỳ trước (như web). */
  const [history, setHistory] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const id = ++run.current;
    const [longer, chosen] = await Promise.all([
      getDashboard('90d').catch(() => null), range === '90d' ? null : getDashboard(range).catch(() => null)]);
    // Đổi khoảng hoặc rời màn trong lúc tải: bỏ kết quả cũ.
    if (id !== run.current) return;
    const value = range === '90d' ? longer : chosen;
    if (longer) setHistory(longer);
    if (value) setData(value);
    setError(!longer || !value);
  }, [range]);
  useFocusEffect(useCallback(() => {
    if (userId) void load();
    return () => { run.current += 1; };
  }, [userId, load]));
  const changeRange = (value: Range) => { setData(null); setError(false); router.setParams({ range: value }); };

  const name = profile?.displayName?.trim() || profile?.penName?.trim() || 'bạn';
  const streak = history?.currentJournalStreak ?? 0;
  const journalDays = history ? history.timeline.filter((day) => day.journalCount > 0).length : null;
  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <View style={styles.header}>
      <AppText variant="handLarge" accessibilityRole="header">
        Chào {name}, <AppText variant="handLarge" style={styles.marker}>hôm nay</AppText> bạn thấy thế nào?</AppText>
      <AppText variant="caption">{formatDay(todayIn(timezone))}{streak ? ` · đã viết ${streak} ngày liên tục` : ''}</AppText>
    </View>
    {userId ? <>
      <DueLetterCard key={`letter-${userId}`} />
      <CheckinActions timezone={timezone} onSaved={() => void load()} />
      <WeeklyShelf key={`shelf-${userId}`} timezone={timezone} journalDays={journalDays}
        mascot={toMascotChoice(profile?.mascot) === 'off' ? undefined : <MascotPanel mascot={profile?.mascot} />} />
      <OverviewData data={data} history={history} error={error} range={range} onRange={changeRange} onRetry={() => void load()} />
      {history && hasData(history) ? <PatternInsightsSection key={`patterns-${userId}`} /> : null}
      <RecentMemories key={`recent-${userId}`} />
    </> : null}
    <View style={styles.support}>
      <Ionicons name="heart-outline" size={22} color={Palette.danger} />
      <View style={styles.flex}>
        <AppText style={styles.bold}>Cần sự trợ giúp khẩn cấp?</AppText>
        <AppText variant="caption">Xem các nguồn hỗ trợ đã được xác minh</AppText>
      </View>
      <AppButton title="Mở hỗ trợ" variant="secondary" style={styles.small} onPress={() => setSupportOpen(true)} />
    </View>
    <AppText variant="caption">Các chỉ số mô tả dữ liệu đã ghi nhận; không dùng để chẩn đoán.</AppText>
    <SafetySupportModal visible={supportOpen} onClose={() => setSupportOpen(false)} />
  </View></Screen>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.four, paddingBottom: Spacing.four },
  header: { gap: Spacing.one, paddingTop: Spacing.two },
  marker: { backgroundColor: Palette.accent },
  support: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: '#F0A8A8', backgroundColor: '#FCEDEC' },
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
});

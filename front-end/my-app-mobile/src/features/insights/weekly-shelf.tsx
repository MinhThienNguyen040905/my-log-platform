import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import type { Report } from '@/features/overview/api';
import { formatShortDay } from '@/lib/date';
import { bookSize, coverIndex, groupByMonth, spineLabel } from './bookshelf';
import { MIN_JOURNAL_DAYS, useReports } from './use-reports';
import { useTheme } from '@/providers/ThemeProvider';

/** Kệ sách tuần ở Tổng quan (spec UC-15): mỗi tuần một cuốn, mới nhất bên trái; chạm để mở `/report/[id]`. */
export function WeeklyShelf({ timezone, journalDays, mascot }: {
  timezone: string; journalDays: number | null; mascot?: ReactNode;
}) {
  const theme = useTheme();
  const shelf = useReports({ type: 'WEEKLY', timezone, journalDays });
  const { reports } = shelf;
  const onShelf = { color: theme.onShelf };
  const empty = !reports ? (shelf.problem ? null : 'Đang tải…') : reports.length ? null
    : shelf.creating ? 'Đang chuẩn bị cuốn sách tuần đầu tiên…'
    : journalDays !== null && journalDays < MIN_JOURNAL_DAYS
      ? `Viết thêm ${MIN_JOURNAL_DAYS - journalDays} ngày nữa là có cuốn sách tuần đầu tiên.`
      : 'Cuốn sách tuần đầu tiên sẽ xuất hiện ở đây.';
  return <View style={styles.wrap}>
    <View style={[styles.case, { backgroundColor: theme.shelf }]}>
      <View style={styles.head}>
        <AppText variant="hand" accessibilityRole="header" style={[styles.flex, onShelf]}>Kệ sách của bạn</AppText>
        <AppButton title="Xem tháng" variant="secondary" style={styles.small} accessibilityLabel="Nhìn lại tháng"
          onPress={() => router.push('/monthly')} />
      </View>
      {mascot ? <View style={styles.mascot}>{mascot}</View> : null}
      {empty ? <AppText style={[styles.empty, onShelf]}>{empty}</AppText> : null}
      {reports?.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.books}>
        {groupByMonth(reports).map((month) => <View key={month.key} style={styles.month}>
          <AppText variant="hand" style={[styles.monthName, onShelf]} maxFontSizeMultiplier={1.3}>
            Tháng {month.month}{month.year === new Date().getFullYear() ? '' : `, ${month.year}`}</AppText>
          <View style={styles.row}>{month.reports.map((report) =>
            <Book key={report.id} report={report} newest={report.id === reports[0].id} />)}</View>
        </View>)}
        {shelf.hasMore ? <AppButton title={shelf.loadingMore ? 'Đang tải…' : 'Cũ hơn'} variant="secondary" style={styles.more}
          disabled={shelf.loadingMore} accessibilityLabel="Xem thêm các tuần cũ" onPress={() => void shelf.loadMore()} /> : null}
      </ScrollView> : null}
      <View style={[styles.board, { backgroundColor: theme.board }]} />
    </View>
    {shelf.moreError ? <AppText variant="caption" accessibilityRole="alert">Chưa tải được các tuần cũ hơn, bạn thử lại nhé.</AppText> : null}
    {shelf.enabled === false ? <AppText variant="caption">Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.</AppText> : null}
    {shelf.problem ? <>
      <AppText variant="caption" accessibilityRole="alert">{shelf.problem}</AppText>
      <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={shelf.retry} />
    </> : null}
  </View>;
}

function Book({ report, newest }: { report: Report; newest: boolean }) {
  const theme = useTheme();
  const pending = ['PENDING', 'PROCESSING'].includes(report.status);
  const { width, height } = bookSize(report);
  const cover = newest ? { background: Palette.accent, text: Palette.ink } : theme.covers[coverIndex(report.from)];
  const range = `${formatShortDay(report.from)} đến ${formatShortDay(report.to)}`;
  const band = [styles.band, { borderColor: cover.text }];
  return <Pressable accessibilityRole="button" accessibilityLabel={pending ? `Tuần ${range}, đang chuẩn bị` : `Mở tuần ${range}`}
    onPress={() => router.push({ pathname: '/report/[id]', params: { id: report.id } })}
    style={({ pressed }) => [styles.book, { width, height, backgroundColor: cover.background },
      pending && styles.pending, pressed && styles.pressed]}>
    <View style={band} />
    {/* React Native không có chữ dọc: xoay cả dòng chữ, khung rộng bằng phần gáy còn trống. */}
    <View style={styles.spine}><AppText numberOfLines={1} maxFontSizeMultiplier={1.3}
      style={[styles.spineText, { width: height - 48, color: cover.text }]}>{spineLabel(report)}</AppText></View>
    <View style={band} />
  </Pressable>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  case: { paddingTop: Spacing.three, paddingBottom: Spacing.three, borderRadius: Radius.card + 4, borderWidth: 2, borderColor: Palette.ink,
    marginRight: 4,
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  flex: { flex: 1 },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4, alignSelf: 'flex-start' },
  mascot: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  empty: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.four },
  books: { alignItems: 'flex-end', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  month: { gap: Spacing.one },
  monthName: { fontSize: 18, lineHeight: 26 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 176 },
  book: { alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderWidth: 2, borderBottomWidth: 0,
    borderColor: Palette.ink, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  pending: { borderStyle: 'dashed', opacity: 0.75 },
  pressed: { transform: [{ translateY: -6 }] },
  band: { width: '100%', height: 7, borderTopWidth: 2, borderBottomWidth: 2 },
  spine: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  spineText: { textAlign: 'center', fontSize: 14, lineHeight: 20, fontWeight: '700', transform: [{ rotate: '-90deg' }] },
  more: { minHeight: 44, marginBottom: Spacing.five },
  board: { height: 12, borderTopWidth: 2, borderBottomWidth: 2, borderColor: Palette.ink },
});

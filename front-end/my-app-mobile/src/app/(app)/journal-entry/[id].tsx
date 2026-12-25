import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, IconButton, Screen, StatusView } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { deleteEntry, favoriteEntry, getEntry, type JournalEntry } from '@/features/journal/api';
import { AnalysisCard } from '@/features/journal/analysis-card';
import { RichDocument } from '@/features/journal/rich-document';
import { needsSafetySupport } from '@/features/safety/api';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { formatDay } from '@/lib/date';
import { successFeedback, tapFeedback } from '@/lib/haptics';

/**
 * Chi tiết bài (spec UC-10 mục 7): ngày → tiêu đề → tâm trạng → nhãn đã gắn (chỉ hiển thị) → nội dung,
 * rồi mục thu gọn "MyLog nhận ra trong bài này". Gắn/gỡ nhãn chỉ trong editor.
 */
export default function JournalDetailScreen() {
  useProtectedProfile();
  const { id, safety } = useLocalSearchParams<{ id: string; safety?: string }>();
  const [safetyOpen, setSafetyOpen] = useState(safety === '1');
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const contentVersion = useRef<number | null>(null);
  const load = useCallback(async (active: () => boolean = () => true) => {
    if (!id) return;
    try {
      const value = await getEntry(id);
      if (!active()) return;
      // Vừa sửa xong quay lại: bản mới có nguy cơ cao thì mở màn hỗ trợ ngay như khi lưu bài mới.
      if (contentVersion.current !== null && contentVersion.current !== value.contentVersion && needsSafetySupport(value.riskLevel)) setSafetyOpen(true);
      contentVersion.current = value.contentVersion;
      setEntry(value); setError(null);
    } catch (cause) { if (active()) setError(cause instanceof Error ? cause.message : 'Không thể tải trang.'); }
  }, [id]);
  // Tải lại mỗi lần quay về màn này để không hiện bản cũ sau khi sửa.
  useFocusEffect(useCallback(() => { let active = true; void load(() => active); return () => { active = false; }; }, [load]));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  const toggleFavorite = async () => { if (!entry) return; setBusy(true); setError(null);
    try { setEntry(await favoriteEntry(entry.id, !entry.favorite)); tapFeedback(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể cập nhật yêu thích.'); }
    finally { setBusy(false); } };
  const remove = async () => { if (!entry) return; setBusy(true); setError(null);
    try { await deleteEntry(entry.id, entry.rowVersion); successFeedback(); router.replace('/journal'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể xóa trang.'); setBusy(false); } };
  const confirmDelete = () => {
    if (Platform.OS === 'web') { if (window.confirm('Xóa trang nhật ký? Thao tác này không thể hoàn tác.')) void remove(); return; }
    Alert.alert('Xóa trang nhật ký?', 'Thao tác này không thể hoàn tác.',
      [{ text: 'Giữ lại', style: 'cancel' }, { text: 'Xóa', style: 'destructive', onPress: () => void remove() }]);
  };

  if (!entry) return <Screen>
    <View style={styles.bar}><IconButton icon="arrow-back" label="Quay lại" onPress={close} /></View>
    <StatusView icon={error ? 'alert-circle-outline' : 'hourglass-outline'} title={error || 'Đang tải trang'}
      onRetry={error && id ? () => { setError(null); void load(); } : undefined} />
  </Screen>;

  const mood = moodInfo(entry.moodCode);
  const risky = needsSafetySupport(entry.riskLevel);
  const tags = entry.tags ?? [];
  return <Screen>
    <View style={styles.bar}>
      <IconButton icon="arrow-back" label="Quay lại" onPress={close} />
      <View style={styles.actions}>
        <IconButton icon={entry.favorite ? 'bookmark' : 'bookmark-outline'} label={entry.favorite ? 'Bỏ yêu thích' : 'Yêu thích'}
          disabled={busy} onPress={() => void toggleFavorite()} />
        <IconButton icon="create-outline" label="Chỉnh sửa" disabled={busy}
          onPress={() => router.push({ pathname: '/journal-editor', params: { id: entry.id } })} />
        <IconButton icon="trash-outline" label="Xóa trang" color={Palette.danger} disabled={busy} onPress={confirmDelete} />
      </View>
    </View>
    <View style={styles.header}>
      <AppText variant="eyebrow" style={styles.muted}>{formatDay(entry.localDate).toUpperCase()}</AppText>
      <AppText variant="display" accessibilityRole="header">{entry.title || 'Trang không tiêu đề'}</AppText>
      {mood || entry.favorite ? <View style={styles.meta}>
        {mood ? <Chip label={`Tâm trạng: ${mood.label}`} dotColor={mood.color} /> : null}
        {entry.favorite ? <Chip label="Đã yêu thích" /> : null}
      </View> : null}
      {tags.length ? <View style={styles.meta} accessibilityLabel={`Nhãn: ${tags.map((tag) => tag.name).join(', ')}`}>
        {tags.map((tag) => <Chip key={tag.id} label={`#${tag.name}`} />)}
      </View> : null}
    </View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <View style={styles.body}><RichDocument key={entry.contentVersion} doc={entry.contentJson} /></View>
    {risky ? <AppButton title="Xem hỗ trợ an toàn" variant="secondary" onPress={() => setSafetyOpen(true)} /> : null}
    <AnalysisCard key={entry.contentVersion} entryId={entry.id} initialStatus={entry.analysisStatus} showSafety={risky} onSafety={() => setSafetyOpen(true)} />
    <SafetySupportModal visible={safetyOpen} onClose={() => setSafetyOpen(false)} onGoHome={() => router.replace('/journal')} />
  </Screen>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.one },
  header: { gap: Spacing.two, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  muted: { color: Palette.secondary },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // Không khung giấy: nội dung nằm thẳng trên nền như editor (spec UC-10 mục 7).
  body: { paddingTop: Spacing.three, paddingBottom: Spacing.four, borderTopWidth: 2, borderTopColor: Palette.muted, marginBottom: Spacing.three },
  error: { color: Palette.danger },
});

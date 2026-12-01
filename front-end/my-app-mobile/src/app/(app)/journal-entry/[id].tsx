import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, IconButton, PaperCard, Screen, StatusView, TextField } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { createTag, deleteEntry, favoriteEntry, getEntry, listTags, setEntryTag,
  type JournalEntry, type JournalTag } from '@/features/journal/api';
import { RichDocument } from '@/features/journal/rich-document';
import { AnalysisCard } from '@/features/journal/analysis-card';
import { needsSafetySupport } from '@/features/safety/api';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { formatDay } from '@/lib/date';
import { successFeedback, tapFeedback } from '@/lib/haptics';

export default function JournalDetailScreen() {
  useProtectedProfile();
  const { id, safety } = useLocalSearchParams<{ id: string; safety?: string }>();
  const [safetyOpen, setSafetyOpen] = useState(safety === '1');
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [tags, setTags] = useState<JournalTag[]>([]);
  const [attached, setAttached] = useState<Set<string>>(new Set());
  const [tagName, setTagName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (entryId: string) => getEntry(entryId).then((value) => {
    setEntry(value); setAttached(new Set((value.tags ?? []).map((tag) => tag.id)));
  });
  useEffect(() => { if (!id) return; let active = true;
    void getEntry(id).then((value) => { if (!active) return;
      setEntry(value); setAttached(new Set((value.tags ?? []).map((tag) => tag.id))); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Không thể tải trang.'); });
    void listTags().then((value) => { if (active) setTags(value); }).catch(() => {});
    return () => { active = false; };
  }, [id]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  const toggleFavorite = async () => { if (!entry) return; setBusy(true); setError(null);
    try { const updated = await favoriteEntry(entry.id, !entry.favorite); setEntry(updated); tapFeedback(); }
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
  const toggleTag = async (tag: JournalTag) => { if (!entry) return;
    const attach = !attached.has(tag.id);
    setBusy(true); setError(null);
    try {
      await setEntryTag(entry.id, tag.id, attach);
      setAttached((current) => { const next = new Set(current); if (attach) next.add(tag.id); else next.delete(tag.id); return next; });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể cập nhật nhãn.'); }
    finally { setBusy(false); }
  };
  const addTag = async () => { if (!entry) return; setBusy(true); setError(null);
    try {
      const tag = await createTag(tagName.trim());
      await setEntryTag(entry.id, tag.id, true);
      setTags((current) => [...current, tag]); setAttached((current) => new Set(current).add(tag.id)); setTagName('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tạo nhãn.'); }
    finally { setBusy(false); }
  };

  if (!entry) return <Screen>
    <View style={styles.bar}><IconButton icon="arrow-back" label="Quay lại" onPress={close} /></View>
    <StatusView icon={error ? 'alert-circle-outline' : 'hourglass-outline'} title={error || 'Đang tải trang'}
      onRetry={error && id ? () => { setError(null); void load(id).catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Không thể tải trang.')); } : undefined} />
  </Screen>;

  const mood = moodInfo(entry.moodCode);
  const risky = needsSafetySupport(entry.riskLevel);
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
    </View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <PaperCard style={styles.paper}><RichDocument doc={entry.contentJson} /></PaperCard>
    {risky ? <AppButton title="Xem hỗ trợ an toàn" variant="secondary" onPress={() => setSafetyOpen(true)} /> : null}
    <AnalysisCard entryId={entry.id} initialStatus={entry.analysisStatus} showSafety={risky} onSafety={() => setSafetyOpen(true)} />
    <SafetySupportModal visible={safetyOpen} onClose={() => setSafetyOpen(false)} onGoHome={() => router.replace('/journal')} />
    <View style={styles.section}>
      <AppText variant="heading">Nhãn</AppText>
      <AppText variant="caption">Chạm để gắn hoặc bỏ nhãn khỏi trang này.</AppText>
      {tags.length ? <View style={styles.meta}>{tags.map((tag) => <Chip key={tag.id} role="checkbox" label={`#${tag.name}`}
        accessibilityLabel={`Nhãn ${tag.name}`} selected={attached.has(tag.id)} disabled={busy} onPress={() => void toggleTag(tag)} />)}
      </View> : null}
      <View style={styles.newTag}>
        <View style={styles.fill}><TextField label="Tên nhãn mới" value={tagName} onChangeText={setTagName} maxLength={60} /></View>
        <AppButton title="Tạo và gắn nhãn" variant="secondary" disabled={busy || !tagName.trim()} onPress={() => void addTag()} />
      </View>
    </View>
  </Screen>;
}
const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.one },
  header: { gap: Spacing.two, paddingVertical: Spacing.three },
  muted: { color: Palette.secondary },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  paper: { minHeight: 200, marginBottom: Spacing.four, marginRight: 4, padding: Spacing.four },
  section: { gap: Spacing.two, paddingVertical: Spacing.four },
  newTag: { gap: Spacing.two },
  fill: { flex: 1 },
  error: { color: Palette.danger },
});

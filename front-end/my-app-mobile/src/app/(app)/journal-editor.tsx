import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppButton, AppText, Chip, IconButton, Screen, StatusView } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Fonts, Palette, Spacing } from '@/constants/theme';
import { formatDay, formatTime, toLocalDate } from '@/lib/date';
import { successFeedback } from '@/lib/haptics';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { ApiError } from '@/lib/api/client';
import { createEntry, documentText, getEntry, textDocument, updateEntry, type JournalEntry } from '@/features/journal/api';
import { readDraft, removeDraft, writeDraft, type JournalDraft } from '@/features/journal/drafts';
import { needsSafetySupport } from '@/features/safety/api';

// Cùng bộ mã và thứ tự với web (`JOURNAL_EMOTION_ORDER`); nhãn và màu lấy từ `constants/labels`.
const moods = ['very-bad', 'sad', 'angry', 'neutral', 'happy'];
function newKey() { return `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`; }

export default function JournalEditorScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const draftId = id || 'new';
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [draft, setDraft] = useState<JournalDraft>({ title: '', body: '', moodCode: '', key: newKey() });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const skipSave = useRef(false);
  useEffect(() => { if (!userId) return; let active = true;
    void (async () => {
      try {
        const local = await readDraft(userId, draftId);
        const remote = id ? await getEntry(id) : null;
        if (!active) return;
        setEntry(remote);
        if (local) {
          setDraft(local);
          if (remote && local.version !== remote.rowVersion) setConflict(true);
        } else if (remote) setDraft({ title: remote.title ?? '', body: documentText(remote.contentJson),
          moodCode: remote.moodCode ?? '', key: newKey(), version: remote.rowVersion });
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Không thể mở trang.'); }
      finally { if (active) setReady(true); }
    })();
    return () => { active = false; };
  }, [userId, draftId, id]);
  useEffect(() => { if (!ready || !userId || skipSave.current) return;
    const timer = setTimeout(() => { if (skipSave.current) return; void writeDraft(userId, draftId, draft)
      .then(() => setSavedAt(new Date()))
      .catch(() => setError('Không thể lưu bản nháp trên thiết bị.')); }, 500);
    return () => clearTimeout(timer);
  }, [draft, draftId, ready, userId]);
  const change = (values: Partial<JournalDraft>) => setDraft((current) => ({ ...current, ...values }));
  const save = async () => {
    if (!userId || !ready || busy) return;
    if (draft.title.trim().length > 160) { setError('Tiêu đề tối đa 160 ký tự.'); return; }
    if (!draft.body.trim()) { setError('Hãy viết nội dung trước khi lưu.'); return; }
    if (draft.body.length > 20000) { setError('Nội dung tối đa 20.000 ký tự.'); return; }
    setBusy(true); setError(null);
    try {
      const input = { title: draft.title.trim(), contentJson: textDocument(draft.body),
        timezone: session.profile?.timezone || 'Asia/Ho_Chi_Minh',
        ...(draft.moodCode ? { moodCode: draft.moodCode } : {}) };
      const saved = entry ? await updateEntry(entry.id, entry.rowVersion, input) : await createEntry(input, draft.key);
      skipSave.current = true;
      await removeDraft(userId, draftId);
      successFeedback();
      // Backend đánh giá rủi ro khi lưu; HIGH/CRITICAL thì mở màn hỗ trợ ngay ở trang chi tiết.
      router.replace({ pathname: '/journal-entry/[id]',
        params: { id: saved.id, ...(needsSafetySupport(saved.riskLevel) ? { safety: '1' } : {}) } });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setConflict(true);
      setError(cause instanceof Error ? cause.message : 'Không thể lưu trang. Bản nháp vẫn còn trên thiết bị.');
    } finally { setBusy(false); }
  };
  const reloadRemote = async () => {
    if (!id || !userId) return; setBusy(true);
    try { const latest = await getEntry(id); setEntry(latest); setConflict(false);
      setDraft({ title: latest.title ?? '', body: documentText(latest.contentJson),
        moodCode: latest.moodCode ?? '', key: newKey(), version: latest.rowVersion });
      await removeDraft(userId, draftId); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải phiên bản mới.'); }
    finally { setBusy(false); }
  };
  const confirmReload = () => {
    if (Platform.OS === 'web') { if (window.confirm('Bỏ bản nháp và tải phiên bản trên máy chủ?')) void reloadRemote(); return; }
    Alert.alert('Bỏ bản nháp?', 'Nội dung đang viết sẽ được thay bằng phiên bản trên máy chủ.',
      [{ text: 'Giữ bản nháp', style: 'cancel' }, { text: 'Tải phiên bản mới', onPress: () => void reloadRemote() }]);
  };
  if (!ready) return <Screen><StatusView title="Đang mở trang viết" message={error ?? undefined} /></Screen>;
  const day = entry ? formatDay(entry.localDate) : formatDay(toLocalDate(new Date()));
  return <Screen scroll={false}>
    <View style={styles.bar}>
      <IconButton icon="arrow-back" label="Quay lại"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/journal'))} />
      <View style={styles.barText}>
        <AppText variant="eyebrow" numberOfLines={1}>{entry ? 'CHỈNH SỬA' : 'TRANG MỚI'} · {day.toUpperCase()}</AppText>
        <AppText variant="caption" numberOfLines={1} accessibilityLiveRegion="polite">
          {savedAt ? `Đã lưu nháp trên máy · ${formatTime(savedAt)}` : 'Bản nháp tự lưu trên máy này'}</AppText>
      </View>
      <AppButton title="Lưu nhật ký" loading={busy} disabled={conflict} onPress={() => void save()} style={styles.save} />
    </View>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {conflict ? <View style={styles.banner} accessibilityRole="alert">
          <AppText>Trang trên máy chủ đã thay đổi. Bản nháp của bạn vẫn được giữ.</AppText>
          <AppButton title="Tải phiên bản mới" variant="secondary" onPress={confirmReload} /></View> : null}
        {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
        <TextInput value={draft.title} onChangeText={(value) => change({ title: value })} maxLength={160}
          placeholder="Tiêu đề (không bắt buộc)" placeholderTextColor={Palette.secondary} accessibilityLabel="Tiêu đề"
          style={styles.title} returnKeyType="next" />
        <TextInput value={draft.body} onChangeText={(value) => change({ body: value })} multiline textAlignVertical="top"
          placeholder="Hôm nay có điều gì bạn muốn nhớ?" placeholderTextColor={Palette.secondary} accessibilityLabel="Nội dung"
          style={styles.body} scrollEnabled={false} />
        <AppText variant="caption" style={styles.count}>{draft.body.length.toLocaleString('vi-VN')} / 20.000 ký tự</AppText>
        <View style={styles.moodBlock}>
          <AppText variant="eyebrow">TÂM TRẠNG</AppText>
          <View style={styles.moods} accessibilityRole="radiogroup" accessibilityLabel="Tâm trạng">
            {moods.map((code) => { const info = moodInfo(code)!;
              return <Chip key={code} label={info.label} dotColor={info.color} selected={draft.moodCode === code}
                onPress={() => change({ moodCode: draft.moodCode === code ? '' : code })} />; })}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
    borderBottomWidth: 2, borderBottomColor: Palette.ink, backgroundColor: Palette.canvas },
  barText: { flex: 1 },
  save: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  banner: { gap: Spacing.two, padding: Spacing.three, borderRadius: 14, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.paper },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: Palette.ink, paddingVertical: Spacing.two },
  body: { minHeight: 320, fontSize: 18, lineHeight: 30, fontFamily: Fonts?.serif, color: Palette.ink,
    backgroundColor: Palette.paper, borderRadius: 14, borderWidth: 2, borderColor: Palette.ink, padding: Spacing.three },
  count: { textAlign: 'right' },
  moodBlock: { gap: Spacing.two },
  moods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  error: { color: Palette.danger } });

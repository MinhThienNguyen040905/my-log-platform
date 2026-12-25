import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, TextInput, View } from 'react-native';
import { AppButton, AppText, IconButton, Screen, StatusView } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { formatDay, formatTime, toLocalDate } from '@/lib/date';
import { successFeedback } from '@/lib/haptics';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { ApiError } from '@/lib/api/client';
import { createEntry, documentText, getEntry, listTags, setEntryTag, textDocument, updateEntry,
  type JournalEntry, type JournalTag } from '@/features/journal/api';
import { isPlainDocument, mobileEditBlocker, prepareContent, type TipTapNode } from '@/features/journal/content';
import { readDraft, removeDraft, writeDraft, type JournalDraft } from '@/features/journal/drafts';
import { countImages, editorImageSrc, ImagePickError, MAX_IMAGES_PER_ENTRY, pickImage, refreshImageUrls, toEditorDocument,
  uploadImage } from '@/features/journal/images';
import { RichEditorArea } from '@/features/journal/rich-editor';
import type { RichEditorController } from '@/features/journal/rich-editor.types';
import { useEditorAssist } from '@/features/companion/editor-assist';
import { MoodBattery } from '@/features/journal/mood-battery';
import { TagPicker } from '@/features/journal/tag-picker';
import { needsSafetySupport } from '@/features/safety/api';
import { useTheme } from '@/providers/ThemeProvider';

function newKey() { return `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function fromEntry(entry: JournalEntry): JournalDraft {
  return { title: entry.title ?? '', body: documentText(entry.contentJson), moodCode: entry.moodCode ?? '', key: newKey(),
    version: entry.rowVersion, tagIds: (entry.tags ?? []).map((tag) => tag.id),
    doc: entry.contentJson ? toEditorDocument(entry.contentJson as TipTapNode) : undefined };
}

export default function JournalEditorScreen() {
  const session = useProtectedProfile();
  const theme = useTheme();
  const userId = session.profile?.userId;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const draftId = id || 'new';
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [draft, setDraft] = useState<JournalDraft>({ title: '', body: '', moodCode: '', key: newKey() });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [tags, setTags] = useState<JournalTag[]>([]);
  /** Tâm trạng chọn trong lần mở này (không tính giá trị có sẵn của bài): chỉ để gợi ý âm thanh, như web. */
  const [pickedMood, setPickedMood] = useState<string | null>(null);
  /** Đổi khi nạp lại bài từ máy chủ để editor khởi tạo lại với nội dung mới. */
  const [editorKey, setEditorKey] = useState(0);
  const skipSave = useRef(false);
  useEffect(() => { if (!userId) return; let active = true;
    void listTags().then((value) => { if (active) setTags(value); }).catch(() => {});
    void (async () => {
      try {
        const local = await readDraft(userId, draftId);
        const remote = id ? await getEntry(id) : null;
        if (!active) return;
        setEntry(remote);
        if (local) {
          // URL ảnh trong bản nháp sống 1 giờ; xin URL mới để ảnh hiện lại (lỗi thì vẫn mở, ảnh vẫn được giữ khi lưu).
          const doc = local.doc ? await refreshImageUrls(local.doc).catch(() => local.doc) : undefined;
          if (!active) return;
          // Bản nháp cũ chưa có nhãn thì lấy nhãn đang gắn trên máy chủ.
          setDraft({ ...local, doc, tagIds: local.tagIds ?? (remote?.tags ?? []).map((tag) => tag.id) });
          if (remote && local.version !== remote.rowVersion) setConflict(true);
        } else if (remote) setDraft(fromEntry(remote));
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
  // Trợ lý và công cụ dịu đọc bản nháp mới nhất khi gửi lượt; chèn câu vào bài qua controller của vùng viết.
  const controllerRef = useRef<RichEditorController | null>(null);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  const assist = useEditorAssist({ controllerRef, moodCode: draft.moodCode || null, pickedMood,
    timezone: session.profile?.timezone || 'Asia/Ho_Chi_Minh',
    getDraft: () => ({ title: draftRef.current.title, text: draftRef.current.body }),
    onApplyTitle: (title) => setDraft((current) => ({ ...current, title: title.slice(0, 160) })) });
  const insertImage = async (source: 'library' | 'camera') => {
    setError(null);
    try {
      const uri = await pickImage(source);
      if (!uri) return;
      setUploading(true);
      const image = await uploadImage(uri);
      controllerRef.current?.insertImage?.(editorImageSrc(image.id, image.url));
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof ImagePickError ? cause.message : 'Không thể thêm ảnh. Vui lòng thử lại.');
    } finally { setUploading(false); }
  };
  const chooseImage = () => {
    if (uploading) return;
    if (countImages(draft.doc) >= MAX_IMAGES_PER_ENTRY) { setError(`Mỗi trang có tối đa ${MAX_IMAGES_PER_ENTRY} ảnh.`); return; }
    Alert.alert('Thêm ảnh', 'Ảnh được thu nhỏ và bỏ thông tin vị trí chụp trước khi tải lên.', [
      { text: 'Chọn từ thư viện', onPress: () => void insertImage('library') },
      { text: 'Chụp ảnh', onPress: () => void insertImage('camera') },
      { text: 'Hủy', style: 'cancel' },
    ]);
  };
  const save = async () => {
    if (!userId || !ready || busy || uploading) return;
    if (draft.title.trim().length > 160) { setError('Tiêu đề tối đa 160 ký tự.'); return; }
    if (!draft.body.trim()) { setError('Hãy viết nội dung trước khi lưu.'); return; }
    if (draft.body.length > 20000) { setError('Nội dung tối đa 20.000 ký tự.'); return; }
    if (countImages(draft.doc) > MAX_IMAGES_PER_ENTRY) { setError(`Mỗi trang có tối đa ${MAX_IMAGES_PER_ENTRY} ảnh.`); return; }
    setBusy(true); setError(null);
    try {
      // Làm sạch giống web trước khi gửi; nội dung backend không nhận thì báo lỗi rõ thay vì 400.
      const contentJson = prepareContent(draft.doc ?? textDocument(draft.body));
      const input = { title: draft.title.trim(), contentJson,
        timezone: session.profile?.timezone || 'Asia/Ho_Chi_Minh',
        ...(draft.moodCode ? { moodCode: draft.moodCode } : {}) };
      const tagIds = draft.tagIds ?? [];
      let saved: JournalEntry;
      if (entry) {
        saved = await updateEntry(entry.id, entry.rowVersion, input);
        // Bài đang sửa: gắn/bỏ nhãn qua API nhãn theo phần khác biệt.
        const before = new Set((entry.tags ?? []).map((tag) => tag.id));
        for (const tagId of tagIds) if (!before.has(tagId)) await setEntryTag(entry.id, tagId, true);
        for (const tagId of before) if (!tagIds.includes(tagId)) await setEntryTag(entry.id, tagId, false);
      } else saved = await createEntry({ ...input, tagIds }, draft.key);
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
      setDraft(fromEntry(latest)); setEditorKey((value) => value + 1);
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
  // Không cho sửa khi editor sẽ làm mất nội dung: câu gợi mở (mọi nền tảng), ảnh/định dạng (ô văn bản thuần trên web).
  const blocker = mobileEditBlocker(entry?.contentJson) ?? (Platform.OS === 'web' && entry && !isPlainDocument(entry.contentJson)
    ? 'Bài này có định dạng chữ. Bản web của ứng dụng chỉ sửa được văn bản thuần; hãy sửa trên điện thoại hoặc trang web MyLog.' : null);
  const day =entry ? formatDay(entry.localDate) : formatDay(toLocalDate(new Date()));
  return <Screen scroll={false}>
    <View style={styles.bar}>
      <IconButton icon="arrow-back" label="Quay lại"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/journal'))} />
      <View style={styles.barText}>
        <AppText variant="eyebrow" numberOfLines={1}>{entry ? 'CHỈNH SỬA' : 'TRANG MỚI'} · {day.toUpperCase()}</AppText>
        <AppText variant="caption" numberOfLines={1} accessibilityLiveRegion="polite">
          {savedAt ? `Đã lưu nháp trên máy · ${formatTime(savedAt)}` : 'Bản nháp tự lưu trên máy này'}</AppText>
      </View>
      <AppButton title="Lưu nhật ký" loading={busy} disabled={conflict || !!blocker || uploading} onPress={() => void save()} style={styles.save} />
    </View>
    {assist.overlays}
    <RichEditorArea key={editorKey} controllerRef={controllerRef} initialContent={draft.doc ?? (draft.body ? textDocument(draft.body) : null)}
      placeholder="Hôm nay có điều gì bạn muốn nhớ?" editable={!blocker}
      onPickImage={Platform.OS === 'web' ? undefined : chooseImage} imageBusy={uploading}
      onChange={(doc) => change({ doc, body: documentText(doc) })}
      header={<>
        {blocker ? <View style={[styles.banner, { backgroundColor: theme.paper }]} accessibilityRole="alert"><AppText>{blocker}</AppText></View> : null}
        {conflict ? <View style={[styles.banner, { backgroundColor: theme.paper }]} accessibilityRole="alert">
          <AppText>Trang trên máy chủ đã thay đổi. Bản nháp của bạn vẫn được giữ.</AppText>
          <AppButton title="Tải phiên bản mới" variant="secondary" onPress={confirmReload} /></View> : null}
        {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
        <MoodBattery value={draft.moodCode} onChange={(code) => { change({ moodCode: code }); setPickedMood(code || null); }} />
        {assist.ambientChip}
        <TextInput value={draft.title} onChangeText={(value) => change({ title: value })} maxLength={160}
          placeholder="Tiêu đề (không bắt buộc)" placeholderTextColor={Palette.secondary} accessibilityLabel="Tiêu đề"
          style={styles.title} returnKeyType="next" />
        <TagPicker tags={tags} selected={draft.tagIds ?? []} disabled={busy}
          onToggle={(tagId) => { const current = draft.tagIds ?? [];
            change({ tagIds: current.includes(tagId) ? current.filter((value) => value !== tagId) : [...current, tagId] }); }}
          onCreated={(tag) => { setTags((current) => [...current, tag]); change({ tagIds: [...(draft.tagIds ?? []), tag.id] }); }} />
        <View style={styles.rule} />
      </>}
      footer={<AppText variant="caption" style={styles.count}>{draft.body.length.toLocaleString('vi-VN')} / 20.000 ký tự</AppText>} />
    {!blocker ? assist.fab : null}
  </Screen>;
}
const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
    borderBottomWidth: 2, borderBottomColor: Palette.ink },
  barText: { flex: 1 },
  save: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  banner: { gap: Spacing.two, padding: Spacing.three, borderRadius: 14, borderWidth: 2, borderColor: Palette.ink },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: Palette.ink, paddingVertical: Spacing.two },
  rule: { height: 2, backgroundColor: Palette.muted, borderRadius: 1 },
  count: { textAlign: 'right' },
  error: { color: Palette.danger } });

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, StyleSheet, TextInput, View } from 'react-native';
import { AppButton, AppText, IconButton, Screen, StatusView } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { formatDay, formatTime, toLocalDate } from '@/lib/date';
import { confirmAction } from '@/lib/confirm';
import { successFeedback } from '@/lib/haptics';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { ApiError } from '@/lib/api/client';
import { createEntry, documentText, getEntry, listTags, textDocument, updateEntry,
  type JournalEntry, type JournalInput, type JournalTag } from '@/features/journal/api';
import { ConflictSheet } from '@/features/journal/conflict-sheet';
import { contentMark, isPlainDocument, mobileEditBlocker, prepareContent, type TipTapNode } from '@/features/journal/content';
import { compareVersions } from '@/features/journal/draft-rules';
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
    version: entry.rowVersion, contentVersion: entry.contentVersion, tagIds: (entry.tags ?? []).map((tag) => tag.id),
    doc: entry.contentJson ? toEditorDocument(entry.contentJson as TipTapNode) : undefined };
}
/** Hai bản có cùng dấu là cùng một bài với người viết; dùng để biết có gì cần giữ hay không. */
function draftMark(draft: JournalDraft): string {
  return JSON.stringify([draft.title.trim(), draft.moodCode, [...(draft.tagIds ?? [])].sort(),
    contentMark(draft.doc ?? (draft.body ? textDocument(draft.body) : null))]);
}
/** Không cho sửa khi editor sẽ làm mất nội dung: câu gợi mở (mọi nền tảng), ảnh/định dạng (ô văn bản thuần trên web). */
function editBlocker(doc: TipTapNode | undefined): string | null {
  return mobileEditBlocker(doc) ?? (Platform.OS === 'web' && doc && !isPlainDocument(doc)
    ? 'Bài này có định dạng chữ. Bản web của ứng dụng chỉ sửa được văn bản thuần; hãy sửa trên điện thoại hoặc trang web MyLog.' : null);
}
const EMPTY: JournalDraft = { title: '', body: '', moodCode: '', key: '' };
type Trouble = 'deleted' | 'maybe-saved';
class EditedElsewhereError extends Error {}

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
  /** Chưa hỏi được máy chủ lúc mở; bài dở trên máy vẫn viết tiếp được. */
  const [offline, setOffline] = useState(false);
  /** Bản trên máy chủ khi bài đã được sửa ở nơi khác: người viết xem rồi chọn. */
  const [rival, setRival] = useState<JournalEntry | null>(null);
  const [rivalOpen, setRivalOpen] = useState(false);
  /** Không lưu đè được nữa, chỉ có thể lưu thành trang mới. */
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [blocker, setBlocker] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [tags, setTags] = useState<JournalTag[]>([]);
  /** Tâm trạng chọn trong lần mở này (không tính giá trị có sẵn của bài): chỉ để gợi ý âm thanh, như web. */
  const [pickedMood, setPickedMood] = useState<string | null>(null);
  /** Đổi khi nạp lại bài từ máy chủ để editor khởi tạo lại với nội dung mới. */
  const [editorKey, setEditorKey] = useState(0);
  const skipSave = useRef(false);
  const draftRef = useRef(draft);
  /** Dấu của bản trên máy chủ (hoặc trang trống); `null` khi chưa biết. Giống dấu này thì không có gì để giữ nháp. */
  const baseRef = useRef<string | null>(null);
  const waiting = useRef(false);
  const stored = useRef(false);
  /** Lần tạo bài chưa rõ kết quả (mất mạng giữa chừng). */
  const sent = useRef<{ key: string; input: JournalInput } | null>(null);
  useEffect(() => { if (!userId) return; let active = true;
    void listTags().then((value) => { if (active) setTags(value); }).catch(() => {});
    void (async () => {
      try {
        const local = await readDraft(userId, draftId);
        let remote: JournalEntry | null = null;
        let failure: unknown = null;
        if (id) { try { remote = await getEntry(id); } catch (cause) { failure = cause; } }
        if (!active) return;
        // Không có gì để hiện: báo lỗi, không mở trang trống (viết vào đó sẽ thành bài khác).
        if (failure && !local) throw failure;
        const fresh = remote ? fromEntry(remote) : null;
        baseRef.current = fresh ? draftMark(fresh) : id ? null : draftMark(EMPTY);
        setEntry(remote);
        let opened = fresh;
        if (local && baseRef.current === draftMark(local)) await removeDraft(userId, draftId);
        else if (local) {
          stored.current = true;
          // URL ảnh trong bản nháp sống 1 giờ; xin URL mới để ảnh hiện lại (lỗi thì vẫn mở, ảnh vẫn được giữ khi lưu).
          const doc = local.doc ? await refreshImageUrls(local.doc).catch(() => local.doc) : undefined;
          // Bản nháp cũ chưa có nhãn thì lấy nhãn đang gắn trên máy chủ.
          opened = { ...local, doc, tagIds: local.tagIds ?? remote?.tags?.map((tag) => tag.id) };
          if (remote) {
            const standing = compareVersions(local, remote);
            if (standing === 'edited') setRival(remote);
            else opened = { ...opened, version: remote.rowVersion, contentVersion: remote.contentVersion };
          } else if (failure instanceof ApiError && failure.status === 404) setTrouble('deleted');
          else if (failure) setOffline(true);
        }
        if (!active) return;
        if (opened) { setDraft(opened); setBlocker(editBlocker(opened.doc)); }
        setReady(true);
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Không thể mở trang.'); }
    })();
    return () => { active = false; };
  }, [userId, draftId, id, attempt]);
  const persist = useCallback(async () => {
    if (!waiting.current || !userId || skipSave.current) return;
    waiting.current = false;
    try {
      // Chưa đổi gì so với bản đã lưu: không giữ nháp, để lần sau không báo xung đột oan.
      if (baseRef.current === draftMark(draftRef.current)) {
        if (stored.current) { stored.current = false; await removeDraft(userId, draftId); setSavedAt(null); }
        return;
      }
      stored.current = true;
      await writeDraft(userId, draftId, draftRef.current);
      setSavedAt(new Date());
    } catch { setError('Không thể lưu bản nháp trên thiết bị.'); }
  }, [userId, draftId]);
  useEffect(() => {
    draftRef.current = draft;
    if (!ready || blocker) return;
    waiting.current = true;
    const timer = setTimeout(() => void persist(), 500);
    return () => clearTimeout(timer);
  }, [draft, ready, blocker, persist]);
  // Rời màn hoặc chuyển sang app khác ngay sau khi gõ: lưu luôn, không chờ hết nửa giây.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => { if (next !== 'active') void persist(); });
    return () => { subscription.remove(); void persist(); };
  }, [persist]);
  const change = (values: Partial<JournalDraft>) => setDraft((current) => ({ ...current, ...values }));
  // Trợ lý và công cụ dịu đọc bản nháp mới nhất khi gửi lượt; chèn câu vào bài qua controller của vùng viết.
  const controllerRef = useRef<RichEditorController | null>(null);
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
  /** Tạo bài. Lần trước mất mạng giữa chừng thì gửi lại đúng bài đó trước (máy chủ không tạo trùng), rồi mới sửa theo bản đang viết. */
  const create = async (input: JournalInput, key: string) => {
    const before = sent.current?.key === key && JSON.stringify(sent.current.input) !== JSON.stringify(input) ? sent.current.input : null;
    if (!before) sent.current = { key, input };
    let created: JournalEntry;
    try { created = await createEntry(before ?? input, key); }
    catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) sent.current = null;
      throw cause;
    }
    return before ? updateEntry(created.id, created.rowVersion, input) : created;
  };
  const update = async (entryId: string, input: JournalInput) => {
    const version = draft.version ?? entry?.rowVersion ?? 0;
    try { return await updateEntry(entryId, version, input); }
    catch (cause) {
      if (!(cause instanceof ApiError) || cause.status !== 409) throw cause;
      const latest = await getEntry(entryId);
      // Lần lưu trước đã tới máy chủ nhưng mất câu trả lời.
      if (draftMark(fromEntry(latest)) === draftMark(draft)) return latest;
      const standing = compareVersions({ version, contentVersion: draft.contentVersion }, latest);
      if (standing === 'touched') return updateEntry(entryId, latest.rowVersion, input);
      if (standing === 'current') throw cause;
      setRival(latest);
      throw new EditedElsewhereError();
    }
  };
  const save = async (asNew = false) => {
    if (!userId || !ready || busy || uploading) return;
    if (draft.title.trim().length > 160) { setError('Tiêu đề tối đa 160 ký tự.'); return; }
    if (!draft.body.trim()) { setError('Hãy viết nội dung trước khi lưu.'); return; }
    if (draft.body.length > 20000) { setError('Nội dung tối đa 20.000 ký tự.'); return; }
    if (countImages(draft.doc) > MAX_IMAGES_PER_ENTRY) { setError(`Mỗi trang có tối đa ${MAX_IMAGES_PER_ENTRY} ảnh.`); return; }
    setBusy(true); setError(null);
    const editing = id && !asNew ? id : null;
    try {
      // Làm sạch giống web trước khi gửi; nội dung backend không nhận thì báo lỗi rõ thay vì 400.
      const contentJson = prepareContent(draft.doc ?? textDocument(draft.body));
      const input: JournalInput = { title: draft.title.trim(), contentJson,
        timezone: session.profile?.timezone || 'Asia/Ho_Chi_Minh',
        ...(draft.moodCode ? { moodCode: draft.moodCode } : {}),
        // Nhãn đi cùng bài trong một lần lưu; chưa biết nhãn đang gắn (mở lúc mất mạng) thì không gửi để giữ nguyên.
        ...(draft.tagIds ? { tagIds: draft.tagIds } : {}) };
      let key = draft.key;
      if (asNew) { key = newKey(); change({ key }); }
      const saved = editing ? await update(editing, input) : await create(input, key);
      skipSave.current = true;
      await removeDraft(userId, draftId).catch(() => {});
      successFeedback();
      // Sửa bài: về lại trang chi tiết đang mở (tự tải bản mới). Bài mới: mở trang chi tiết.
      // Backend đánh giá rủi ro khi lưu; HIGH/CRITICAL thì trang chi tiết mở màn hỗ trợ ngay.
      if (editing && router.canGoBack()) router.back();
      else router.replace({ pathname: '/journal-entry/[id]',
        params: { id: saved.id, ...(needsSafetySupport(saved.riskLevel) ? { safety: '1' } : {}) } });
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : null;
      if (status !== 0) setOffline(false);
      const imageProblem = cause instanceof ApiError && status === 409 && !!cause.detail?.includes('ảnh');
      if (cause instanceof EditedElsewhereError) setRivalOpen(true);
      else if (editing && status === 404) setTrouble('deleted');
      else if (!editing && status === 409 && !imageProblem) setTrouble('maybe-saved');
      else setError(status === 0 ? 'Chưa có mạng nên chưa lưu lên được. Bài vẫn được giữ trên máy; hãy bấm Lưu lại khi có mạng.'
        : imageProblem ? (cause as ApiError).detail ?? null
          : cause instanceof Error ? cause.message : 'Không thể lưu trang. Bản nháp vẫn còn trên thiết bị.');
    } finally { setBusy(false); }
  };
  const keepMine = () => {
    if (!rival) return;
    baseRef.current = draftMark(fromEntry(rival));
    change({ version: rival.rowVersion, contentVersion: rival.contentVersion });
    setRival(null); setRivalOpen(false);
  };
  const takeOther = () => confirmAction('Bỏ bản đang viết?', 'Bản đang viết trên máy này sẽ mất, không lấy lại được.',
    { yes: 'Bỏ bản đang viết', no: 'Quay lại', destructive: true }, () => {
      if (!rival) return;
      const next = fromEntry(rival);
      baseRef.current = draftMark(next);
      setEntry(rival); setDraft(next); setBlocker(editBlocker(next.doc)); setEditorKey((value) => value + 1);
      setRival(null); setRivalOpen(false); setError(null);
    });
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  if (!ready) return <Screen>
    <IconButton icon="arrow-back" label="Quay lại" onPress={goBack} />
    <StatusView icon={error ? 'cloud-offline-outline' : undefined} title={error ? 'Chưa mở được trang' : 'Đang mở trang viết'} message={error ?? undefined}
      onRetry={error ? () => { setError(null); setAttempt((value) => value + 1); } : undefined} />
  </Screen>;
  const day = entry ? formatDay(entry.localDate) : formatDay(toLocalDate(new Date()));
  return <Screen scroll={false}>
    <View style={styles.bar}>
      <IconButton icon="arrow-back" label="Quay lại"
        onPress={goBack} />
      <View style={styles.barText}>
        <AppText variant="eyebrow" numberOfLines={1}>{id ? 'CHỈNH SỬA' : 'TRANG MỚI'} · {day.toUpperCase()}</AppText>
        <AppText variant="caption" numberOfLines={1} accessibilityLiveRegion="polite">
          {savedAt ? `Đã lưu nháp trên máy · ${formatTime(savedAt)}` : 'Bản nháp tự lưu trên máy này'}</AppText>
      </View>
      <AppButton title="Lưu nhật ký" loading={busy} disabled={!!rival || !!trouble || !!blocker || uploading} onPress={() => void save()} style={styles.save} />
    </View>
    {assist.overlays}
    {rival ? <ConflictSheet visible={rivalOpen} entry={rival} onClose={() => setRivalOpen(false)} onKeepMine={keepMine} onUseOther={takeOther} /> : null}
    <RichEditorArea key={editorKey} controllerRef={controllerRef} initialContent={draft.doc ?? (draft.body ? textDocument(draft.body) : null)}
      placeholder="Hôm nay có điều gì bạn muốn nhớ?" editable={!blocker}
      onPickImage={Platform.OS === 'web' ? undefined : chooseImage} imageBusy={uploading}
      onChange={(doc) => change({ doc, body: documentText(doc) })}
      header={<>
        {blocker ? <View style={[styles.banner, { backgroundColor: theme.paper }]} accessibilityRole="alert"><AppText>{blocker}</AppText></View> : null}
        {rival ? <View style={[styles.banner, { backgroundColor: theme.paper }]} accessibilityRole="alert">
          <AppText>Trang này đã được sửa ở nơi khác. Bản bạn đang viết vẫn được giữ trên máy.</AppText>
          <AppButton title="Xem và chọn bản" variant="secondary" onPress={() => setRivalOpen(true)} /></View> : null}
        {trouble ? <View style={[styles.banner, { backgroundColor: theme.paper }]} accessibilityRole="alert">
          <AppText>{trouble === 'deleted' ? 'Trang này đã bị xóa ở nơi khác. Bản bạn đang viết vẫn được giữ trên máy.'
            : 'Trang này có thể đã được lưu ở lần trước. Hãy xem lại danh sách Nhật ký trước khi lưu thêm một trang.'}</AppText>
          <AppButton title="Lưu thành trang mới" variant="secondary" loading={busy} disabled={uploading} onPress={() => void save(true)} /></View> : null}
        {offline ? <AppText variant="caption">Chưa có mạng. Bạn cứ viết tiếp, bài được giữ trên máy này.</AppText> : null}
        {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
        <MoodBattery value={draft.moodCode} onChange={(code) => {
          // Bài đã lưu kèm tâm trạng: máy chủ chỉ nhận đổi sang mức khác, chưa có cách bỏ hẳn.
          if (!code && entry?.moodCode) return;
          change({ moodCode: code }); setPickedMood(code || null); }} />
        {assist.ambientChip}
        <TextInput value={draft.title} onChangeText={(value) => change({ title: value })} maxLength={160}
          placeholder="Tiêu đề (tùy chọn)" placeholderTextColor={Palette.secondary} accessibilityLabel="Tiêu đề"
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

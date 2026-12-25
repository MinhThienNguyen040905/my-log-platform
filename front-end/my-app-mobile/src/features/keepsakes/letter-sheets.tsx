import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Sheet } from '@/components/ui';
import { Palette, Shelf, Spacing } from '@/constants/theme';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { confirmDelete } from '@/lib/confirm';
import { formatFullDate, toLocalDate } from '@/lib/date';
import { createLetter, deleteLetter, letterError, updateLetter, type LetterResult, type LetterSummary, type UpdateLetter } from './api';
import { LetterBodyField, LetterTitleField, OpenDateField } from './letter-fields';
import { resolveOpenOn, type OpenChoice } from './open-date';

export const UNTITLED_LETTER = 'Gửi mình sau này';
export type LetterDraft = { title: string; body: string; choice: OpenChoice; customDate: string };
export const NEW_LETTER: LetterDraft = { title: '', body: '', choice: 'halfYear', customDate: '' };

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Trả `true` khi làm xong. */
  const run = async (operation: () => Promise<unknown>, failed?: () => void) => {
    setBusy(true); setError(null);
    try { await operation(); return true; }
    catch (cause) { setError(letterError(cause)); failed?.(); return false; }
    finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}
const Problem = ({ error }: { error: string | null }) =>
  (error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null);

/** Viết thư mới. Bản nháp nằm ở ngoài nên đóng nhầm không mất chữ; chỉ xóa nháp khi đã cất xong. */
export function NewLetterSheet({ today, draft, onDraft, onSaved, onClose }: {
  today: string; draft: LetterDraft; onDraft: (draft: LetterDraft | null) => void; onSaved: (letter: LetterSummary) => void; onClose: () => void;
}) {
  const { busy, error, setError, run } = useAction();
  const [support, setSupport] = useState<'link' | 'saved' | null>(null);
  const change = (part: Partial<LetterDraft>) => { if (!busy) { setError(null); onDraft({ ...draft, ...part }); } };
  const save = async () => {
    const openOn = resolveOpenOn(draft.choice, draft.customDate, today);
    if (!draft.body.trim()) { setError('Bạn viết vài chữ rồi hãy cất nhé.'); return; }
    if (openOn === undefined) { setError('Chọn một ngày sau hôm nay, trong vòng 10 năm.'); return; }
    let result: LetterResult | null = null;
    await run(async () => { result = await createLetter({ title: draft.title.trim() || undefined, body: draft.body, openOn }); });
    const saved = result as LetterResult | null;
    if (!saved) return;
    onDraft(null); onSaved(saved.letter);
    // Nguồn hỗ trợ mở chồng ngay trên pop-up này; đóng nó thì đóng cả hai.
    if (saved.showSupport) setSupport('saved'); else onClose();
  };
  return <Sheet visible title="Viết cho mình sau này" onClose={onClose}>
    <LetterTitleField value={draft.title} onChange={(title) => change({ title })} />
    <LetterBodyField value={draft.body} onChange={(body) => change({ body })} />
    <OpenDateField today={today} choice={draft.choice} customDate={draft.customDate}
      onChange={(choice, customDate) => change({ choice, customDate })} />
    <Problem error={error} />
    <AppButton title="Cất thư" loading={busy} onPress={() => void save()} />
    <Pressable accessibilityRole="button" onPress={() => setSupport('link')} style={styles.link}><AppText style={styles.linkText}>Nguồn hỗ trợ</AppText></Pressable>
    <AppText variant="caption">Chỉ bạn đọc được thư. AI không đọc và không viết thay.</AppText>
    <SafetySupportModal visible={support !== null} onClose={() => { setSupport(null); if (support === 'saved') onClose(); }} />
  </Sheet>;
}

/** Đổi tiêu đề hoặc ngày mở của thư chưa mở; nội dung vẫn đóng. */
export function ClosedLetterSheet({ letter, today, onChanged, onClose }: {
  letter: LetterSummary; today: string; onChanged: () => void; onClose: () => void;
}) {
  const { busy, error, setError, run } = useAction();
  const [title, setTitle] = useState(letter.title ?? '');
  const initial: OpenChoice = letter.openOn ? 'date' : 'anytime';
  const [choice, setChoice] = useState<OpenChoice>(initial);
  const [customDate, setCustomDate] = useState(letter.openOn ?? '');
  // Thư đã tới ngày mà chỉ đổi tiêu đề thì giữ nguyên ngày cũ.
  const sameDate = choice === initial && customDate === (letter.openOn ?? '');
  const save = async () => {
    const openOn = resolveOpenOn(choice, customDate, today);
    if (!sameDate && openOn === undefined) { setError('Chọn một ngày sau hôm nay, trong vòng 10 năm.'); return; }
    const when: UpdateLetter = sameDate ? {} : openOn ? { openOn } : { anytime: true };
    if (await run(() => updateLetter(letter, { title: title.trim(), ...when }), onChanged)) { onChanged(); onClose(); }
  };
  return <Sheet visible title="Đổi ngày mở" onClose={onClose}>
    <LetterTitleField value={title} onChange={setTitle} />
    <OpenDateField today={today} choice={choice} customDate={customDate} onChange={(next, date) => { setChoice(next); setCustomDate(date); setError(null); }} />
    <Problem error={error} />
    <AppButton title="Lưu" loading={busy} onPress={() => void save()} />
  </Sheet>;
}

/** Thư đang mở. Nội dung chỉ nằm trong pop-up này, gấp lại là bỏ khỏi bộ nhớ. */
export function OpenLetterSheet({ letter, opened, onChanged, onClose }: {
  /** Bản mới nhất trong danh sách, để lưu lại được sau khi bị sửa ở nơi khác. */
  letter: LetterSummary; opened: LetterResult; onChanged: () => void; onClose: () => void;
}) {
  const { busy, error, run } = useAction();
  const [body, setBody] = useState(opened.body ?? '');
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(null);
  const [support, setSupport] = useState(opened.showSupport);
  const save = async () => {
    if (!draft?.body.trim()) return;
    if (await run(async () => {
      const result = await updateLetter(letter, { title: draft.title.trim(), body: draft.body });
      setBody(result.body ?? draft.body);
      if (result.showSupport) setSupport(true);
    }, onChanged)) { setDraft(null); onChanged(); }
  };
  const remove = () => confirmDelete('Xóa lá thư này?', 'Xóa rồi không lấy lại được.',
    () => void run(() => deleteLetter(letter.id), onChanged).then((done) => { if (done) { onChanged(); onClose(); } }));
  // Đang sửa thì chạm ra ngoài không đóng, để không mất phần vừa viết.
  return <Sheet visible title={letter.title ?? UNTITLED_LETTER} onClose={() => { if (!draft) onClose(); }}>
    {draft ? <>
      <LetterTitleField value={draft.title} onChange={(title) => setDraft({ ...draft, title })} />
      <LetterBodyField value={draft.body} onChange={(text) => setDraft({ ...draft, body: text })} />
      <Problem error={error} />
      <AppButton title="Lưu" loading={busy} disabled={!draft.body.trim()} onPress={() => void save()} />
      <AppButton title="Hủy" variant="secondary" disabled={busy} onPress={() => setDraft(null)} />
    </> : <>
      <View style={styles.paper}><AppText variant="hand" style={styles.text} selectable>{body}</AppText></View>
      <AppText variant="caption">Viết ngày {formatFullDate(toLocalDate(new Date(letter.createdAt)))}</AppText>
      <Problem error={error} />
      <View style={styles.actions}>
        <AppButton title="Gấp lại" style={styles.small} onPress={onClose} />
        <AppButton title="Sửa thư" variant="secondary" style={styles.small} disabled={busy} onPress={() => setDraft({ title: letter.title ?? '', body })} />
        <AppButton title="Xóa" variant="secondary" style={styles.small} disabled={busy} onPress={remove} />
      </View>
    </>}
    <SafetySupportModal visible={support} onClose={() => setSupport(false)} />
  </Sheet>;
}

const styles = StyleSheet.create({
  error: { color: Palette.danger },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
  paper: { padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: 4, backgroundColor: Shelf.page },
  text: { fontSize: 21, lineHeight: 32 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
});

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppButton, AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { confirmAction, confirmDelete } from '@/lib/confirm';
import { formatFullDate } from '@/lib/date';
import {
  deleteLetter, getPreferences, letterError, listLetters, openLetter, savePreferences, type LetterResult, type LetterSummary,
} from './api';
import { ClosedLetterSheet, NEW_LETTER, NewLetterSheet, OpenLetterSheet, UNTITLED_LETTER, type LetterDraft } from './letter-sheets';
import { useDraft } from './use-draft';
import { useTheme } from '@/providers/ThemeProvider';

type Open = { kind: 'new' } | { kind: 'closed'; id: string } | { kind: 'read'; result: LetterResult };

/** Ngăn Thư (UC-18): phong bì không lộ nội dung, mở ra mới tải thư. */
export function LettersBox({ userId, today }: { userId: string; today: string }) {
  const [letters, setLetters] = useState<LetterSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dueCard, setDueCard] = useState<boolean | null>(null);
  const [draft, setDraft] = useDraft<LetterDraft>(userId, 'letter');
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setLetters(await listLetters()); setLoadFailed(false); } catch { setLoadFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => {
    void load();
    void getPreferences().then((value) => setDueCard(value.letterDueCard)).catch(() => {});
  }, [load]));
  const reload = () => void load();
  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError(null); setSaved(null);
    try { await operation(); } catch (cause) { setError(letterError(cause)); }
    finally { setBusy(false); void load(); }
  };
  const read = (letter: LetterSummary, early: boolean) =>
    void run(async () => { const result = await openLetter(letter.id, early); setOpen({ kind: 'read', result }); });
  const readEarly = (letter: LetterSummary) => confirmAction('Mở sớm?',
    `Thư này bạn định mở ${formatFullDate(letter.openOn!)}. Vẫn mở bây giờ chứ?`, { yes: 'Mở luôn', no: 'Để dành' }, () => read(letter, true));
  const remove = (letter: LetterSummary) => confirmDelete('Xóa lá thư này?', 'Xóa rồi không lấy lại được.',
    () => void run(() => deleteLetter(letter.id)));
  const changeDueCard = (value: boolean) => {
    setDueCard(value); setError(null);
    savePreferences(value).then((result) => setDueCard(result.letterDueCard))
      .catch((cause) => { setDueCard(!value); setError(letterError(cause)); });
  };

  const current = (id: string) => letters?.find((letter) => letter.id === id);
  const closed = open?.kind === 'closed' ? current(open.id) : undefined;
  const written = !!draft && !!(draft.title.trim() || draft.body.trim());
  return <View style={styles.stack}>
    <AppButton title={written ? 'Viết tiếp lá thư đang dở' : 'Viết một lá thư'} onPress={() => { setSaved(null); setOpen({ kind: 'new' }); }} />
    <AppText variant="caption">Chỉ bạn đọc được thư. AI không đọc và không viết thay.</AppText>
    <View accessibilityLiveRegion="polite">{saved ? <AppText style={styles.bold}>{saved}</AppText> : null}</View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {loadFailed ? <View style={styles.start}>
      <AppText accessibilityRole="alert">Chưa tải được thư.</AppText>
      <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={reload} />
    </View> : !letters ? <AppText variant="caption">Đang tải…</AppText> : null}
    {letters && !letters.length ? <AppText>Chưa có lá thư nào. Lá đầu tiên có thể chỉ một câu.</AppText> : null}
    {letters?.map((letter) => <Envelope key={letter.id} letter={letter} busy={busy} onRead={() => read(letter, false)}
      onReadEarly={() => readEarly(letter)} onChange={() => { setSaved(null); setOpen({ kind: 'closed', id: letter.id }); }} onDelete={() => remove(letter)} />)}
    {dueCard !== null ? <View style={styles.setting}>
      <AppText style={styles.flex}>Báo trên Tổng quan khi thư đến ngày mở</AppText>
      <Switch accessibilityLabel="Báo trên Tổng quan khi thư đến ngày mở" value={dueCard} onValueChange={changeDueCard}
        trackColor={{ false: Palette.muted, true: Palette.accent }} thumbColor={Palette.ink} />
    </View> : null}

    {open?.kind === 'new' ? <NewLetterSheet today={today} draft={draft ?? NEW_LETTER} onDraft={setDraft} onClose={() => setOpen(null)}
      onSaved={(letter) => { setSaved(letter.openOn ? `Đã cất thư. Hẹn bạn ${formatFullDate(letter.openOn)}.` : 'Đã cất thư.'); reload(); }} /> : null}
    {closed ? <ClosedLetterSheet key={closed.id} letter={closed} today={today} onChanged={reload} onClose={() => setOpen(null)} /> : null}
    {open?.kind === 'read' ? <OpenLetterSheet key={open.result.letter.id} letter={current(open.result.letter.id) ?? open.result.letter}
      opened={open.result} onChanged={reload} onClose={() => setOpen(null)} /> : null}
  </View>;
}

function Envelope({ letter, busy, onRead, onReadEarly, onChange, onDelete }: {
  letter: LetterSummary; busy: boolean; onRead: () => void; onReadEarly: () => void; onChange: () => void; onDelete: () => void;
}) {
  const theme = useTheme();
  const opened = letter.state === 'OPENED';
  const due = letter.state === 'READY' && !!letter.openOn;
  const title = letter.title ?? UNTITLED_LETTER;
  const status = opened ? 'Đã mở.' : !letter.openOn ? 'Mở lúc nào cũng được.' : due ? 'Đã đến ngày mở.' : `Mở ${formatFullDate(letter.openOn)}.`;
  return <View style={[styles.envelope, { backgroundColor: theme.notes[0] }, due && styles.due]}>
    <Svg width="100%" height={64} viewBox="0 0 320 84" preserveAspectRatio="none">
      <Path d="M0 0h320L160 58z" fill={due ? Palette.accent : Palette.surface} stroke={Palette.ink} strokeWidth={2} />
    </Svg>
    <View style={styles.inside}>
      <AppText variant="hand" style={styles.title}>{title}</AppText>
      <AppText variant="caption">{status}</AppText>
      <View style={styles.actions}>
        {letter.state === 'SEALED'
          ? <AppButton title="Mở sớm" accessibilityLabel={`Mở sớm: ${title}`} variant="secondary" style={styles.small} disabled={busy} onPress={onReadEarly} />
          : <AppButton title={opened ? 'Đọc lại' : 'Mở thư'} accessibilityLabel={`${opened ? 'Đọc lại' : 'Mở thư'}: ${title}`}
            variant={opened ? 'secondary' : 'primary'} style={styles.small} disabled={busy} onPress={onRead} />}
        {!opened ? <AppButton title="Đổi ngày" accessibilityLabel={`Đổi ngày: ${title}`} variant="secondary" style={styles.small} disabled={busy} onPress={onChange} /> : null}
        <AppButton title="Xóa" accessibilityLabel={`Xóa: ${title}`} variant="secondary" style={styles.small} disabled={busy} onPress={onDelete} />
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  start: { alignItems: 'flex-start', gap: Spacing.two },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  envelope: { overflow: 'hidden', borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.paper },
  due: { borderWidth: 3 },
  inside: { gap: Spacing.one, paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  title: { fontSize: 22, lineHeight: 30 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
  setting: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48 },
});

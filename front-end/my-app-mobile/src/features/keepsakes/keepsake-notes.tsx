import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { todayIn } from '@/features/selfcare/habit-days';
import { formatFullDate } from '@/lib/date';
import { ACHIEVEMENTS } from './achievements';
import { letterError, listAchievements, listLetters, listWins, openLetter, type Achievement, type LetterSummary, type Win } from './api';
import { UNTITLED_LETTER } from './letter-sheets';
import { useTheme } from '@/providers/ThemeProvider';

const MAX_LETTERS = 5;
const MAX_ACHIEVEMENTS = 3;
/** Số tiến bộ nhỏ để chọn ngẫu nhiên; cũng là mức nhiều nhất API trả một lần. */
const RECENT_WINS = 50;

/** Tải một phần; hỏng phần nào chỉ báo phần đó. */
function useLoad<T>(fetch: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => fetch().then((value) => { setData(value); setFailed(false); }).catch(() => setFailed(true)), [fetch]);
  useEffect(() => { void load(); }, [load]);
  return { data, failed, load };
}
const recentWins = async () => (await listWins(null, RECENT_WINS)).items;

/** Thẻ Lời nhắn trong Công cụ dịu (spec 16): thư mở được hôm nay, một tiến bộ nhỏ, thành tựu gần nhất. Không nhắc tới thư chưa đến ngày. */
export function KeepsakeNotes({ timezone, onOpenBox }: { timezone: string; onOpenBox: () => void }) {
  const letters = useLoad(listLetters), wins = useLoad(recentWins), achievements = useLoad(listAchievements);
  const today = todayIn(timezone);
  const available = (letters.data ?? []).filter((letter) => !letter.openOn || letter.openOn <= today).slice(0, MAX_LETTERS);
  const earned = (achievements.data ?? []).filter((item) => item.code in ACHIEVEMENTS).slice(0, MAX_ACHIEVEMENTS);
  const parts = [letters, wins, achievements];
  const empty = parts.every((part) => part.data) && !available.length && !wins.data?.length && !earned.length;
  return <View style={styles.stack}>
    {parts.some((part) => !part.data && !part.failed) ? <AppText variant="caption">Đang tải…</AppText> : null}
    {empty ? <AppText>Thư gửi chính mình, việc nhỏ bạn ghi lại và thành tựu sẽ hiện ở đây.</AppText> : null}
    {letters.failed ? <LoadError text="Chưa tải được thư." onRetry={letters.load} /> : null}
    {available.length ? <LetterNotes letters={available} /> : null}
    {wins.failed ? <LoadError text="Chưa tải được tiến bộ nhỏ." onRetry={wins.load} /> : null}
    {wins.data?.length ? <WinNote wins={wins.data} /> : null}
    {achievements.failed ? <LoadError text="Chưa tải được thành tựu." onRetry={achievements.load} /> : null}
    {earned.length ? <Medals items={earned} /> : null}
    <Pressable accessibilityRole="link" style={styles.link} onPress={onOpenBox}><AppText style={styles.linkText}>Mở Hộp lưu giữ</AppText></Pressable>
  </View>;
}

const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => <View style={styles.error}>
  <AppText accessibilityRole="alert">{text}</AppText>
  <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={onRetry} />
</View>;

/** Nội dung thư chỉ nằm trong bộ nhớ khi thẻ này đang mở. */
function LetterNotes({ letters }: { letters: LetterSummary[] }) {
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [support, setSupport] = useState(false);
  const read = async (id: string) => {
    setBusy(true); setError(null);
    try {
      const result = await openLetter(id, false);
      setBodies((current) => ({ ...current, [id]: result.body ?? '' }));
      if (result.showSupport) setSupport(true);
    } catch (cause) { setError(letterError(cause)); }
    finally { setBusy(false); }
  };
  return <View style={styles.group}>
    <AppText variant="hand" accessibilityRole="header">Thư mở được hôm nay</AppText>
    {letters.map((letter) => {
      const title = letter.title ?? UNTITLED_LETTER, body = bodies[letter.id];
      return body !== undefined ? <View key={letter.id} style={[styles.card, styles.paper]}>
        <AppText style={styles.bold}>{title}</AppText>
        <AppText variant="hand" style={styles.letter} selectable>{body}</AppText>
      </View> : <Pressable key={letter.id} accessibilityRole="button" accessibilityLabel={`Mở thư: ${title}`} disabled={busy}
        onPress={() => void read(letter.id)} style={[styles.card, styles.row]}>
        <Ionicons name="mail-outline" size={24} color={Palette.ink} />
        <View style={styles.flex}><AppText style={styles.bold}>{title}</AppText><AppText variant="caption">Chạm để mở</AppText></View>
      </Pressable>;
    })}
    {error ? <AppText accessibilityRole="alert" style={styles.danger}>{error}</AppText> : null}
    <SafetySupportModal visible={support} onClose={() => setSupport(false)} />
  </View>;
}

/** Mỗi lần một điều, bắt đầu từ một điều ngẫu nhiên. */
function WinNote({ wins }: { wins: Win[] }) {
  const theme = useTheme();
  const [start] = useState(() => Math.random());
  const [step, setStep] = useState(0);
  const win = wins[(Math.floor(start * wins.length) + step) % wins.length];
  return <View style={styles.group}>
    <AppText variant="hand" accessibilityRole="header">Một điều bạn đã làm được</AppText>
    <View style={[styles.card, styles.win, { backgroundColor: theme.notes[0] }]} accessibilityLiveRegion="polite">
      <AppText>{win.text}</AppText>
      <AppText variant="caption">{formatFullDate(win.occurredOn)}{win.source === 'JOURNAL' ? ' · Từ nhật ký' : ''}</AppText>
    </View>
    {wins.length > 1 ? <Pressable accessibilityRole="button" style={styles.link} onPress={() => setStep(step + 1)}>
      <AppText style={styles.linkText}>Xem điều khác</AppText></Pressable> : null}
  </View>;
}

const Medals = ({ items }: { items: Achievement[] }) => <View style={styles.group}>
  <AppText variant="hand" accessibilityRole="header">Thành tựu</AppText>
  {items.map((item) => <View key={item.code} style={[styles.card, styles.row]} accessible>
    <Ionicons name="medal-outline" size={24} color={Palette.ink} />
    <View style={styles.flex}><AppText style={styles.bold}>{ACHIEVEMENTS[item.code].name}</AppText><AppText variant="caption">{formatFullDate(item.earnedOn)}</AppText></View>
  </View>)}
</View>;

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  group: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  danger: { color: Palette.danger },
  error: { alignItems: 'flex-start', gap: Spacing.two },
  small: { minHeight: 44, paddingHorizontal: Spacing.three },
  card: { padding: Spacing.three - 4, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  paper: { gap: Spacing.one, backgroundColor: Palette.page },
  win: { gap: Spacing.one },
  letter: { fontSize: 20, lineHeight: 30 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
});

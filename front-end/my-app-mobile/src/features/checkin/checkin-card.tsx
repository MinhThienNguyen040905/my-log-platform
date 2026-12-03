import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet, TextField } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { MoodBattery } from '@/features/journal/mood-battery';
import { successFeedback } from '@/lib/haptics';
import { getCheckin, saveCheckin, type Checkin } from './api';
import { ACTIVITY_LABELS, activitiesForSave, activityChoices, DEFAULTS, NOTE_MAX, roundScore, todayIn } from './labels';

type Props = { timezone: string; onSaved?: () => void };

const hours = (minutes: number | null) => (minutes === null ? null : Math.round((minutes / 60) * 10) / 10);

/** Thẻ "Check-in hôm nay" ở tab Tổng quan (spec 04-checkin mục 7). */
export function CheckinCard({ timezone, onSaved }: Props) {
  const today = todayIn(timezone);
  const [checkin, setCheckin] = useState<Checkin | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(0);
  const load = useCallback(() => {
    setError(null);
    getCheckin(today).then(setCheckin).catch(() => setError('Không tải được check-in hôm nay.'));
  }, [today]);
  useFocusEffect(load);

  const mood = moodInfo(checkin?.moodCode);
  const activities = (checkin?.activities ?? []).map((activity) => ACTIVITY_LABELS[activity.code] ?? activity.code);
  return <View style={styles.card}>
    <View style={styles.head}>
      <View style={styles.icon}><Ionicons name="checkmark-done" size={20} color={Palette.ink} /></View>
      <View style={styles.flex}>
        <AppText variant="heading">Check-in hôm nay</AppText>
        <AppText variant="caption">{checkin ? 'Bạn đã check-in hôm nay.' : 'Vài giây ghi lại cảm xúc, áp lực, năng lượng và giấc ngủ của bạn.'}</AppText>
      </View>
    </View>
    {error ? <AppText variant="caption" accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {checkin ? <View style={styles.summary}>
      <View style={styles.row}>
        {mood ? <Chip label={mood.label} dotColor={mood.color} /> : null}
        {checkin.stressScore !== null ? <Chip label={`Áp lực ${checkin.stressScore}/10`} /> : null}
        {checkin.energyScore !== null ? <Chip label={`Năng lượng ${checkin.energyScore}/10`} /> : null}
        {checkin.sleepMinutes !== null ? <Chip label={`Ngủ ${hours(checkin.sleepMinutes)} giờ`} /> : null}
      </View>
      {activities.length ? <AppText variant="caption">Hoạt động: {activities.join(', ')}</AppText> : null}
    </View> : null}
    {checkin !== undefined || error
      ? <AppButton title={checkin ? 'Sửa check-in' : 'Check-in ngay'} variant={checkin ? 'secondary' : 'primary'}
        onPress={() => setOpen((value) => value + 1)} />
      : <AppText variant="caption">Đang tải…</AppText>}
    {/* Gắn lại mỗi lần mở để form khởi tạo từ check-in mới nhất. */}
    {open ? <CheckinSheet key={open} checkin={checkin ?? null} localDate={today} timezone={timezone}
      onClose={() => setOpen(0)} onSaved={(saved) => { setCheckin(saved); setOpen(0); successFeedback(); onSaved?.(); }} /> : null}
  </View>;
}

type SheetProps = { checkin: Checkin | null; localDate: string; timezone: string; onClose: () => void; onSaved: (checkin: Checkin) => void };

function CheckinSheet({ checkin, localDate, timezone, onClose, onSaved }: SheetProps) {
  const [moodCode, setMoodCode] = useState(checkin?.moodCode ?? '');
  const [stress, setStress] = useState(checkin?.stressScore ?? DEFAULTS.stress);
  const [energy, setEnergy] = useState(checkin?.energyScore ?? DEFAULTS.energy);
  const [sleepHours, setSleepHours] = useState(hours(checkin?.sleepMinutes ?? null) ?? DEFAULTS.sleepHours);
  const [selected, setSelected] = useState<string[]>((checkin?.activities ?? []).map((activity) => activity.code));
  const [note, setNote] = useState(checkin?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choices = activityChoices(checkin?.activities ?? []);

  const save = async () => {
    if (!moodCode) { setError('Hãy chọn cảm xúc của bạn.'); return; }
    if (note.length > NOTE_MAX) { setError('Ghi chú tối đa 4000 ký tự.'); return; }
    setBusy(true); setError(null);
    try {
      onSaved(await saveCheckin(localDate, {
        timezone, moodCode, stressScore: roundScore(stress), energyScore: roundScore(energy),
        sleepMinutes: Math.round(sleepHours * 60), note: note.trim() || null,
        activities: activitiesForSave(selected, checkin?.activities ?? []),
      }));
    } catch {
      // Lỗi: giữ nguyên dữ liệu đã nhập để thử lại.
      setError('Chưa lưu được check-in. Dữ liệu bạn nhập vẫn còn, hãy thử lại.');
    } finally { setBusy(false); }
  };

  return <Sheet visible title="Check-in hôm nay" onClose={onClose}>
    <MoodBattery value={moodCode} onChange={setMoodCode} />
    <Score label="Áp lực" icon="flash-outline" value={stress} min={1} max={10} suffix="/10" color="#F59E0B" onChange={setStress} />
    <Score label="Năng lượng" icon="battery-charging-outline" value={energy} min={1} max={10} suffix="/10" color="#16A34A" onChange={setEnergy} />
    <Score label="Giấc ngủ" icon="moon-outline" value={sleepHours} min={0} max={24} suffix=" giờ" color="#3B82F6" onChange={setSleepHours} />
    <View style={styles.group}>
      <AppText variant="eyebrow">HÔM NAY BẠN ĐÃ LÀM GÌ?</AppText>
      <AppText variant="caption">Không bắt buộc. Chọn những việc đã làm để MyLog nhận ra điều gì thường đi cùng ngày dễ chịu của bạn.</AppText>
      <View style={styles.row}>{choices.map((code) => <Chip key={code} role="checkbox" label={ACTIVITY_LABELS[code] ?? code}
        selected={selected.includes(code)}
        onPress={() => setSelected((current) => current.includes(code) ? current.filter((value) => value !== code) : [...current, code])} />)}</View>
    </View>
    <TextField label="Ghi chú ngắn (không bắt buộc)" value={note} onChangeText={setNote} multiline maxLength={NOTE_MAX}
      placeholder="Một điều nhỏ về hôm nay…" />
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title="Lưu check-in" loading={busy} onPress={() => void save()} />
  </Sheet>;
}

type ScoreProps = { label: string; icon: keyof typeof Ionicons.glyphMap; value: number; min: number; max: number; suffix: string;
  color: string; onChange: (value: number) => void };

/** Thanh trượt bước 0,5 như web; screen reader đọc giá trị kèm đơn vị. */
function Score({ label, icon, value, min, max, suffix, color, onChange }: ScoreProps) {
  return <View style={styles.score}>
    <View style={styles.scoreHead}>
      <View style={styles.scoreLabel}><Ionicons name={icon} size={16} color={color} /><AppText style={styles.bold}>{label}</AppText></View>
      <AppText style={styles.bold}>{value}{suffix}</AppText>
    </View>
    <Slider value={value} minimumValue={min} maximumValue={max} step={0.5} onValueChange={onChange}
      minimumTrackTintColor={color} maximumTrackTintColor={Palette.muted} thumbTintColor={Palette.ink}
      accessibilityLabel={label} accessibilityValue={{ text: `${value}${suffix}` }} style={styles.slider} />
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2, borderColor: Palette.ink,
    backgroundColor: Palette.surface, marginRight: 4,
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.accent, borderWidth: 2, borderColor: Palette.ink,
    alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  summary: { gap: Spacing.one },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  group: { gap: Spacing.two },
  score: { gap: 2 },
  scoreHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bold: { fontWeight: '700' },
  slider: { height: 40 },
  error: { color: Palette.danger },
});

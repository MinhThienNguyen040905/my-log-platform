import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { createHabit, updateHabit, type FrequencyType, type Habit, type HabitInput } from './api';
import { HABIT_TEMPLATES, UNITS, WEEKDAYS } from './labels';

type Props = { visible: boolean; goalId: string | null; habit?: Habit | null; onClose: () => void; onSaved: () => void };

const ALL_DAYS = WEEKDAYS.map((day) => day.value);

const BLANK: HabitInput = { title: '', targetValue: 1, unit: 'times', frequencyType: 'DAILY' };
const weeklyDays = (input: HabitInput) => (input.frequencyType === 'WEEKLY' && input.daysOfWeek?.length ? input.daysOfWeek : [1, 3, 5]);

/**
 * Pop-up thêm thói quen (từ mẫu hoặc tự đặt) hoặc sửa thói quen đã có.
 * Nơi dùng gắn `key` mới mỗi lần mở để form khởi tạo lại từ `habit`.
 */
export function HabitSheet({ visible, goalId, habit, onClose, onSaved }: Props) {
  const initial: HabitInput = habit ? { title: habit.title, targetValue: habit.targetValue, unit: habit.unit,
    frequencyType: habit.frequencyType === 'WEEKLY' ? 'WEEKLY' : 'DAILY', daysOfWeek: habit.daysOfWeek ?? undefined,
    toolCode: habit.toolCode } : BLANK;
  const [template, setTemplate] = useState<string | null>(null);
  const [title, setTitle] = useState(initial.title);
  const [target, setTarget] = useState(String(initial.targetValue));
  const [unit, setUnit] = useState(initial.unit);
  const [frequency, setFrequency] = useState<FrequencyType>(initial.frequencyType);
  const [days, setDays] = useState<number[]>(weeklyDays(initial));
  const [toolCode, setToolCode] = useState<HabitInput['toolCode']>(initial.toolCode ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = (input: HabitInput) => {
    setTitle(input.title); setTarget(String(input.targetValue)); setUnit(input.unit);
    setFrequency(input.frequencyType); setDays(weeklyDays(input)); setToolCode(input.toolCode ?? null);
  };

  const toggleDay = (value: number) => setDays((current) =>
    current.includes(value) ? current.filter((day) => day !== value) : [...current, value].sort());

  const save = async () => {
    const value = Number(target.replace(',', '.'));
    if (!title.trim()) { setError('Nhập tên thói quen.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('Mục tiêu phải là số lớn hơn 0.'); return; }
    if (frequency === 'WEEKLY' && !days.length) { setError('Chọn ít nhất một ngày trong tuần.'); return; }
    const input: HabitInput = { title: title.trim(), targetValue: value, unit, frequencyType: frequency,
      daysOfWeek: frequency === 'WEEKLY' ? days : ALL_DAYS, toolCode: toolCode ?? undefined };
    setBusy(true); setError(null);
    try {
      if (habit) await updateHabit(habit, { ...input, toolCode: toolCode ?? '' });
      else if (goalId) await createHabit(goalId, input);
      onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể lưu thói quen.'); }
    finally { setBusy(false); }
  };

  return <Sheet visible={visible} title={habit ? 'Sửa thói quen' : 'Thói quen mới'} onClose={onClose}>
    {!habit ? <View style={styles.group}>
      <AppText variant="eyebrow">BẮT ĐẦU TỪ MẪU</AppText>
      <View style={styles.row}>
        {HABIT_TEMPLATES.map((item) => <Chip key={item.code} label={item.input.title} selected={template === item.code}
          onPress={() => { setTemplate(item.code); apply(item.input); }} />)}
        <Chip label="Tự đặt" selected={template === null} onPress={() => { setTemplate(null); apply(BLANK); }} />
      </View>
    </View> : null}
    <TextField label="Tên thói quen" value={title} onChangeText={(value) => { setTitle(value); }} maxLength={160} />
    <View style={styles.inline}>
      <View style={styles.target}><TextField label="Mục tiêu" value={target} onChangeText={setTarget} keyboardType="decimal-pad" /></View>
      <View style={styles.units}>
        <AppText variant="eyebrow">ĐƠN VỊ</AppText>
        <View style={styles.row}>{Object.entries(UNITS).map(([code, label]) =>
          <Chip key={code} label={label} selected={unit === code} onPress={() => setUnit(code)} />)}</View>
      </View>
    </View>
    <View style={styles.group}>
      <AppText variant="eyebrow">LẶP LẠI</AppText>
      <View style={styles.row}>
        <Chip label="Mỗi ngày" selected={frequency === 'DAILY'} onPress={() => setFrequency('DAILY')} />
        <Chip label="Theo ngày trong tuần" selected={frequency === 'WEEKLY'} onPress={() => setFrequency('WEEKLY')} />
      </View>
      {frequency === 'WEEKLY' ? <View style={styles.row} accessibilityLabel="Các ngày trong tuần">
        {WEEKDAYS.map((day) => <Chip key={day.value} role="checkbox" label={day.short} selected={days.includes(day.value)}
          onPress={() => toggleDay(day.value)} />)}
      </View> : null}
    </View>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title={habit ? 'Lưu thói quen' : 'Thêm thói quen'} loading={busy} onPress={() => void save()} />
  </Sheet>;
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  inline: { gap: Spacing.three },
  target: { width: 140 },
  units: { gap: Spacing.two },
  error: { color: Palette.danger },
});

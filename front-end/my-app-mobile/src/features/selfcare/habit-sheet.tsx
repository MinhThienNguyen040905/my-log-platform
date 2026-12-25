import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { createGoal, createHabit, deleteHabit, updateHabit, type FrequencyType, type Goal, type Habit, type HabitInput } from './api';
import { confirmDelete } from '@/lib/confirm';
import { HABIT_STATUSES, HABIT_TEMPLATES, UNITS, WEEKDAYS } from './labels';

type Props = { habit: Habit | null; /** Tên điền sẵn khi thêm mới. */ title?: string; goals: Goal[]; onClose: () => void; onSaved: () => void };

const NEW_GOAL = 'NEW';

const BLANK: HabitInput = { title: '', targetValue: 1, unit: 'times', frequencyType: 'DAILY' };
const weeklyDays = (input: HabitInput) => (input.frequencyType === 'WEEKLY' && input.daysOfWeek?.length ? input.daysOfWeek : [1, 3, 5]);

/**
 * Pop-up thêm thói quen (từ mẫu hoặc tự đặt, chọn mục tiêu để gắn), sửa hoặc xóa thói quen đã có.
 * Nơi dùng chỉ gắn pop-up khi mở để form khởi tạo lại từ `habit`.
 */
export function HabitSheet({ habit, title: presetTitle = '', goals, onClose, onSaved }: Props) {
  const initial: HabitInput = habit ? { title: habit.title, targetValue: habit.targetValue, unit: habit.unit,
    frequencyType: habit.frequencyType === 'WEEKLY' ? 'WEEKLY' : 'DAILY', daysOfWeek: habit.daysOfWeek ?? undefined,
    toolCode: habit.toolCode } : { ...BLANK, title: presetTitle };
  const activeGoals = goals.filter((goal) => goal.status === 'ACTIVE');
  const [goalId, setGoalId] = useState(activeGoals[0]?.id ?? NEW_GOAL);
  const [goalTitle, setGoalTitle] = useState('Chăm sóc nhịp sống mỗi ngày');
  /** Mục tiêu vừa tạo nhưng thói quen lưu hỏng: thử lại thì dùng tiếp, không tạo thêm mục tiêu. */
  const [createdGoalId, setCreatedGoalId] = useState<string | null>(null);
  const [status, setStatus] = useState(habit?.status ?? 'ACTIVE');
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

  const save = () => {
    const value = Number(target.replace(',', '.'));
    if (!title.trim()) { setError('Nhập tên thói quen.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('Số lượng phải lớn hơn 0.'); return; }
    if (frequency === 'WEEKLY' && !days.length) { setError('Chọn ít nhất một ngày trong tuần.'); return; }
    const input: HabitInput = { title: title.trim(), targetValue: value, unit, frequencyType: frequency,
      daysOfWeek: frequency === 'WEEKLY' ? days : undefined, toolCode: toolCode ?? undefined };
    void run(async () => {
      if (habit) { await updateHabit(habit, { ...input, toolCode: toolCode ?? '', status }); return; }
      let target = goalId === NEW_GOAL ? createdGoalId : goalId;
      if (!target) {
        target = (await createGoal({ category: 'CUSTOM', title: goalTitle.trim() || 'Chăm sóc nhịp sống mỗi ngày' })).id;
        setCreatedGoalId(target);
      }
      await createHabit(target, input);
    });
  };
  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await operation(); onSaved(); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa lưu được, bạn thử lại nhé.'); setBusy(false); }
  };
  const remove = (target: Habit) => confirmDelete('Xóa thói quen này?', `"${target.title}" và lịch sử đánh dấu của nó sẽ bị xóa vĩnh viễn.`,
    () => void run(() => deleteHabit(target.id)));
  // Thói quen lưu hỏng sau khi đã tạo mục tiêu: tải lại để mục tiêu đó hiện ra.
  const close = () => { if (createdGoalId) onSaved(); onClose(); };

  return <Sheet visible title={habit ? 'Sửa thói quen' : 'Thói quen mới'} onClose={close}>
    {!habit ? <View style={styles.group}>
      <AppText variant="eyebrow">BẮT ĐẦU TỪ MẪU</AppText>
      <View style={styles.row}>
        {HABIT_TEMPLATES.map((item) => <Chip key={item.code} label={item.input.title} selected={template === item.code}
          onPress={() => { setTemplate(item.code); apply(item.input); }} />)}
        <Chip label="Tự đặt" selected={template === null} onPress={() => { setTemplate(null); apply(BLANK); }} />
      </View>
    </View> : null}
    <TextField label="Tên thói quen" value={title} onChangeText={setTitle} maxLength={160} />
    {!habit ? <View style={styles.group}>
      <AppText variant="eyebrow">GẮN VỚI MỤC TIÊU</AppText>
      <View style={styles.row}>
        {activeGoals.map((goal) => <Chip key={goal.id} label={goal.title} selected={goalId === goal.id} onPress={() => setGoalId(goal.id)} />)}
        <Chip label="Mục tiêu mới" selected={goalId === NEW_GOAL} onPress={() => setGoalId(NEW_GOAL)} />
      </View>
      {goalId === NEW_GOAL && !createdGoalId
        ? <TextField label="Tên mục tiêu" value={goalTitle} onChangeText={setGoalTitle} maxLength={160} /> : null}
    </View> : null}
    <View style={styles.inline}>
      <View style={styles.target}><TextField label="Số lượng" value={target} onChangeText={setTarget} keyboardType="decimal-pad" /></View>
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
    {habit ? <View style={styles.group}>
      <AppText variant="eyebrow">TRẠNG THÁI</AppText>
      <View style={styles.row}>{Object.entries(HABIT_STATUSES).map(([value, label]) =>
        <Chip key={value} label={label} selected={status === value} onPress={() => setStatus(value)} />)}</View>
    </View> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title={habit ? 'Lưu thói quen' : 'Thêm thói quen'} loading={busy} onPress={save} />
    {habit ? <AppButton title="Xóa thói quen" variant="secondary" disabled={busy} onPress={() => remove(habit)} /> : null}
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

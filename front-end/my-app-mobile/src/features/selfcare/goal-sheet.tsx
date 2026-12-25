import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet, TextField } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { createGoal, deleteGoal, updateGoal, type Goal } from './api';
import { confirmDelete } from '@/lib/confirm';
import { GOAL_CATEGORIES, GOAL_STATUSES, type GoalCategory } from './labels';

type Props = { goal: Goal | null; onClose: () => void; onSaved: () => void };

/**
 * Pop-up tạo, sửa hoặc xóa mục tiêu. Nhóm chỉ chọn khi tạo (backend không cho đổi nhóm).
 * Nơi dùng chỉ gắn pop-up khi mở để form khởi tạo lại từ `goal`.
 */
export function GoalSheet({ goal, onClose, onSaved }: Props) {
  const [category, setCategory] = useState<GoalCategory>((goal?.category as GoalCategory) ?? 'CUSTOM');
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [status, setStatus] = useState(goal?.status ?? 'ACTIVE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    if (!title.trim()) { setError('Nhập tên mục tiêu.'); return; }
    // Backend không nhận xuống dòng và chưa có cách xóa trống mô tả đã lưu.
    const cleanDescription = description.replace(/\s+/g, ' ').trim();
    if (goal?.description && !cleanDescription) { setError('Mô tả đã lưu chưa xóa trống được, bạn có thể sửa lại nội dung.'); return; }
    const input = { title: title.trim(), description: cleanDescription || null };
    void run(async () => { if (goal) await updateGoal(goal, { ...input, status }); else await createGoal({ category, ...input }); });
  };
  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await operation(); onSaved(); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa lưu được, bạn thử lại nhé.'); setBusy(false); }
  };
  const remove = (target: Goal) => confirmDelete('Xóa mục tiêu này?', target.habits.length
    ? `"${target.title}" cùng ${target.habits.length} thói quen gắn kèm và lịch sử đánh dấu của chúng sẽ bị xóa vĩnh viễn.`
    : `"${target.title}" sẽ bị xóa vĩnh viễn.`, () => void run(() => deleteGoal(target.id)));
  return <Sheet visible title={goal ? 'Sửa mục tiêu' : 'Mục tiêu mới'} onClose={onClose}>
    {!goal ? <View style={styles.group}>
      <AppText variant="eyebrow">NHÓM</AppText>
      <View style={styles.row}>{(Object.keys(GOAL_CATEGORIES) as GoalCategory[]).map((value) =>
        <Chip key={value} label={GOAL_CATEGORIES[value]} selected={category === value} onPress={() => setCategory(value)} />)}</View>
    </View> : null}
    <TextField label="Tên mục tiêu" value={title} onChangeText={setTitle} maxLength={160} placeholder="Ví dụ: Ngủ đủ giấc hơn" />
    <TextField label="Mô tả (không bắt buộc)" value={description} onChangeText={setDescription} maxLength={300} />
    {goal ? <View style={styles.group}>
      <AppText variant="eyebrow">TRẠNG THÁI</AppText>
      <View style={styles.row}>{Object.entries(GOAL_STATUSES).map(([value, label]) =>
        <Chip key={value} label={label} selected={status === value} onPress={() => setStatus(value)} />)}</View>
    </View> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title={goal ? 'Lưu mục tiêu' : 'Tạo mục tiêu'} loading={busy} onPress={save} />
    {goal ? <AppButton title="Xóa mục tiêu" variant="secondary" disabled={busy} onPress={() => remove(goal)} /> : null}
  </Sheet>;
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { color: Palette.danger },
});

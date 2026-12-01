import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet, TextField } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { createGoal, updateGoal, type Goal } from './api';
import { GOAL_CATEGORIES, type GoalCategory } from './labels';

type Props = { visible: boolean; goal?: Goal | null; onClose: () => void; onSaved: () => void };

/**
 * Pop-up tạo hoặc sửa mục tiêu. Nhóm chỉ chọn khi tạo (backend không cho đổi nhóm).
 * Nơi dùng gắn `key` mới mỗi lần mở để form khởi tạo lại từ `goal`.
 */
export function GoalSheet({ visible, goal, onClose, onSaved }: Props) {
  const [category, setCategory] = useState<GoalCategory>((goal?.category as GoalCategory) ?? 'CUSTOM');
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!title.trim()) { setError('Nhập tên mục tiêu.'); return; }
    setBusy(true); setError(null);
    try {
      const input = { title: title.trim(), description: description.trim() || null };
      if (goal) await updateGoal(goal, input); else await createGoal({ category, ...input });
      onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể lưu mục tiêu.'); }
    finally { setBusy(false); }
  };
  return <Sheet visible={visible} title={goal ? 'Sửa mục tiêu' : 'Mục tiêu mới'} onClose={onClose}>
    {!goal ? <View style={styles.group}>
      <AppText variant="eyebrow">NHÓM</AppText>
      <View style={styles.row}>{(Object.keys(GOAL_CATEGORIES) as GoalCategory[]).map((value) =>
        <Chip key={value} label={GOAL_CATEGORIES[value]} selected={category === value} onPress={() => setCategory(value)} />)}</View>
    </View> : null}
    <TextField label="Tên mục tiêu" value={title} onChangeText={setTitle} maxLength={160} placeholder="Ví dụ: Ngủ đủ giấc hơn" />
    <TextField label="Mô tả (không bắt buộc)" value={description} onChangeText={setDescription} maxLength={500} multiline />
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title={goal ? 'Lưu mục tiêu' : 'Tạo mục tiêu'} loading={busy} onPress={() => void save()} />
  </Sheet>;
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { color: Palette.danger },
});

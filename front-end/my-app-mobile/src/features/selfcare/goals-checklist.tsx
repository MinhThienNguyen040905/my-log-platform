import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, IconButton, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import type { Goal } from './api';
import { GOAL_STATUSES } from './labels';
import { useTheme } from '@/providers/ThemeProvider';

/** Mục tiêu của bạn (spec UC-16): danh sách đánh dấu xong, có tiến độ. Thói quen nằm ở khung phía trên. */
export function GoalsChecklist({ goals, busy, onToggle, onEdit, onAdd }: {
  goals: Goal[]; busy: boolean; onToggle: (goal: Goal) => void; onEdit: (goal: Goal) => void; onAdd: () => void;
}) {
  const theme = useTheme();
  const done = goals.filter((goal) => goal.status === 'COMPLETED').length;
  return <PaperCard style={styles.card}>
    <AppText variant="hand" accessibilityRole="header">Mục tiêu của bạn</AppText>
    {goals.length ? <>
      <AppText variant="caption" accessibilityLiveRegion="polite">Xong {done}/{goals.length}</AppText>
      <View style={styles.track}><View style={[styles.fill, { backgroundColor: theme.done, width: `${(done / goals.length) * 100}%` }]} /></View>
    </> : <AppText>Bạn chưa đặt mục tiêu nào. Khi muốn, thêm một việc nhỏ ở đây nhé.</AppText>}
    {goals.map((goal) => {
      const completed = goal.status === 'COMPLETED';
      return <View key={goal.id} style={styles.goal}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={goal.title} accessibilityState={{ checked: completed, disabled: busy }}
          disabled={busy} onPress={() => onToggle(goal)} style={styles.main}>
          <View style={[styles.box, completed && { backgroundColor: theme.done }]}>
            {completed ? <Ionicons name="checkmark" size={18} color={Palette.ink} /> : null}
          </View>
          <View style={styles.flex}>
            <AppText style={[styles.title, completed && styles.struck]}>{goal.title}</AppText>
            {goal.status !== 'ACTIVE' && !completed ? <AppText variant="caption">{GOAL_STATUSES[goal.status] ?? goal.status}</AppText> : null}
            {goal.description ? <AppText variant="caption">{goal.description}</AppText> : null}
            {goal.habits.length ? <AppText variant="caption">{goal.habits.length} thói quen gắn với mục tiêu này</AppText> : null}
          </View>
        </Pressable>
        <IconButton icon="create-outline" label={`Sửa mục tiêu ${goal.title}`} disabled={busy} onPress={() => onEdit(goal)} />
      </View>;
    })}
    <AppButton title="Thêm mục tiêu" variant="secondary" style={styles.small} onPress={onAdd} />
  </PaperCard>;
}

const styles = StyleSheet.create({
  card: { marginRight: 4 },
  track: { height: 14, borderWidth: 2, borderColor: Palette.ink, borderRadius: 7, overflow: 'hidden', backgroundColor: Palette.surface },
  fill: { height: '100%' },
  goal: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: Palette.muted },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 4, minHeight: 48, paddingVertical: Spacing.two },
  box: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Palette.ink, borderRadius: 6,
    backgroundColor: Palette.surface },
  flex: { flex: 1 },
  title: { fontWeight: '600' },
  struck: { textDecorationLine: 'line-through', color: Palette.secondary },
  small: { minHeight: 44, alignSelf: 'flex-start', marginTop: Spacing.one },
});

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SegmentedControl, Sheet } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

/**
 * Emoji chèn vào bài như ký tự thường trong `text` (spec UC-08 mục 7): không cần node hay contract mới.
 * Bộ chọn lọc gọn, hợp với nhật ký; không có emoji gắn với tự hại hay bạo lực.
 */
const GROUPS = {
  feel: { label: 'Cảm xúc', items: ['😊', '😄', '🥰', '😌', '🙂', '😐', '😕', '😔', '😢', '😭', '😤', '😠', '😴', '🥱', '😮‍💨', '🤗', '🥹', '😅', '🤔', '😳', '💪', '🙏', '❤️', '💔'] },
  nature: { label: 'Trời', items: ['☀️', '🌤️', '⛅', '🌧️', '⛈️', '🌈', '❄️', '🌙', '⭐', '🌸', '🌻', '🍀', '🌿', '🍂', '🌊', '🔥'] },
  food: { label: 'Ăn uống', items: ['☕', '🍵', '🧋', '🍜', '🍚', '🍞', '🥗', '🍎', '🍰', '🍫', '🍕', '🥤'] },
  activity: { label: 'Hoạt động', items: ['📚', '✍️', '💻', '🏃', '🧘', '🚶', '🎧', '🎮', '🎬', '🎨', '🛌', '🛒', '✈️', '🏠', '🏫', '💼'] },
  symbol: { label: 'Ký hiệu', items: ['✨', '🎉', '✅', '❗', '❓', '💡', '📌', '🎯', '🔔', '💬', '🫶', '👍'] },
} as const;
type GroupKey = keyof typeof GROUPS;

type Props = { visible: boolean; onClose: () => void; onPick: (emoji: string) => void };

export function EmojiSheet({ visible, onClose, onPick }: Props) {
  const [group, setGroup] = useState<GroupKey>('feel');
  return <Sheet visible={visible} title="Chèn emoji" onClose={onClose}>
    <SegmentedControl accessibilityLabel="Nhóm emoji" value={group} onChange={setGroup}
      options={(Object.keys(GROUPS) as GroupKey[]).map((key) => ({ value: key, label: GROUPS[key].label }))} />
    <View style={styles.grid}>
      {GROUPS[group].items.map((emoji) => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Chèn ${emoji}`}
        onPress={() => { tapFeedback(); onPick(emoji); onClose(); }} style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
        <Text style={styles.emoji}>{emoji}</Text>
      </Pressable>)}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, paddingBottom: Spacing.two },
  cell: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: Palette.muted },
  emoji: { fontSize: 28 },
});

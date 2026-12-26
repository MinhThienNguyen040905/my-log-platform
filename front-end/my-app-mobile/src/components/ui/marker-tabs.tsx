import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

type Props<T extends string> = { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; accessibilityLabel: string };

/** Chọn một trong vài mục bằng chữ, mục đang chọn được tô bút dạ lime. Dùng trong hoặc cạnh khung giấy thay cho `SegmentedControl`. */
export function MarkerTabs<T extends string>({ options, value, onChange, accessibilityLabel }: Props<T>) {
  return <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
    {options.map((option) => {
      const selected = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected, checked: selected }}
        accessibilityLabel={option.label} style={styles.tab} onPress={() => { if (!selected) { tapFeedback(); onChange(option.value); } }}>
        {selected ? <View style={styles.marker} /> : null}
        <AppText style={[styles.label, selected && styles.selected]}>{option.label}</AppText>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.two },
  tab: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 6 },
  marker: { position: 'absolute', left: 1, right: 1, bottom: 9, height: 13, backgroundColor: Palette.accent, transform: [{ rotate: '-1.2deg' }],
    borderTopLeftRadius: 7, borderTopRightRadius: 3, borderBottomRightRadius: 8, borderBottomLeftRadius: 2 },
  label: { fontWeight: '500', color: Palette.secondary },
  selected: { fontWeight: '700', color: Palette.ink },
});

import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { Palette, Radius } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

type Option<T extends string> = { value: T; label: string };
type Props<T extends string> = { options: Option<T>[]; value: T; onChange: (value: T) => void; accessibilityLabel: string };

export function SegmentedControl<T extends string>({ options, value, onChange, accessibilityLabel }: Props<T>) {
  return <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
    {options.map((option) => {
      const selected = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected, checked: selected }}
        accessibilityLabel={option.label} style={[styles.segment, selected && styles.selected]}
        onPress={() => { if (!selected) { tapFeedback(); onChange(option.value); } }}>
        <AppText style={[styles.label, selected && styles.selectedLabel]}>{option.label}</AppText>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.control - 4 },
  selected: { backgroundColor: Palette.ink },
  label: { fontSize: 14, fontWeight: '700' },
  selectedLabel: { color: Palette.accent },
});

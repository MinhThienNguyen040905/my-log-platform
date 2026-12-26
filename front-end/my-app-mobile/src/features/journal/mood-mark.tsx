import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette } from '@/constants/theme';

/** Tâm trạng dạng chấm mực và chữ, không đóng khung. */
export function MoodMark({ label, color }: { label: string; color: string }) {
  return <View style={styles.row}><View style={[styles.dot, { backgroundColor: color }]} /><AppText style={styles.text}>{label}</AppText></View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 13, height: 13, marginRight: 6, borderWidth: 1.5, borderColor: Palette.ink,
    borderTopLeftRadius: 7, borderTopRightRadius: 6, borderBottomRightRadius: 8, borderBottomLeftRadius: 6 },
  text: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
});

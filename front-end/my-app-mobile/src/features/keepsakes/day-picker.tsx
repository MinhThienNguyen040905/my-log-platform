import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, IconButton } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { monthWeeks } from '@/features/selfcare/habit-days';
import { formatDay, formatMonth, WEEKDAY_SHORT } from '@/lib/date';
import { tapFeedback } from '@/lib/haptics';
import { addMonths } from './open-date';

/** Lịch chọn một ngày trong khoảng `min`–`max`. Khoảng dài hơn một năm thì có thêm nút nhảy từng năm. */
export function DayPicker({ value, min, max, onChange }: { value: string; min?: string; max: string; onChange: (date: string) => void }) {
  const [month, setMonth] = useState(() => (value || min || max).slice(0, 7));
  const first = min?.slice(0, 7) ?? '0000-00';
  const last = max.slice(0, 7);
  const years = first !== '0000-00' && addMonths(`${first}-01`, 12).slice(0, 7) <= last;
  const shift = (months: number) => {
    const next = addMonths(`${month}-01`, months).slice(0, 7);
    setMonth(next < first ? first : next > last ? last : next);
  };
  return <View style={styles.wrap}>
    <View style={styles.bar}>
      {years ? <IconButton icon="play-back-outline" label="Năm trước" disabled={month <= first} onPress={() => shift(-12)} /> : null}
      <IconButton icon="chevron-back" label="Tháng trước" disabled={month <= first} onPress={() => shift(-1)} />
      <AppText style={styles.month} accessibilityLiveRegion="polite">{formatMonth(`${month}-01`)}</AppText>
      <IconButton icon="chevron-forward" label="Tháng sau" disabled={month >= last} onPress={() => shift(1)} />
      {years ? <IconButton icon="play-forward-outline" label="Năm sau" disabled={month >= last} onPress={() => shift(12)} /> : null}
    </View>
    <View style={styles.row}>{WEEKDAY_SHORT.map((day) => <AppText key={day} variant="caption" style={styles.weekday}>{day}</AppText>)}</View>
    {monthWeeks(`${month}-01`).map((days, row) => <View key={row} style={styles.row}>{days.map((date, index) => {
      if (!date) return <View key={index} style={styles.cell} />;
      const disabled = date > max || (!!min && date < min);
      const selected = date === value;
      return <Pressable key={date} disabled={disabled} accessibilityRole="button" accessibilityLabel={formatDay(date)}
        accessibilityState={{ selected, disabled }} onPress={() => { tapFeedback(); onChange(date); }}
        style={[styles.cell, selected && styles.selected]}>
        <AppText maxFontSizeMultiplier={1.3} style={[styles.day, disabled && styles.disabled, selected && styles.bold]}>{Number(date.slice(8))}</AppText>
      </Pressable>;
    })}</View>)}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { padding: Spacing.two, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  bar: { flexDirection: 'row', alignItems: 'center' },
  month: { flex: 1, textAlign: 'center', fontWeight: '700' },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  selected: { backgroundColor: Palette.accent, borderColor: Palette.ink },
  day: { fontSize: 15, lineHeight: 20 },
  disabled: { color: Palette.secondary, opacity: 0.45 },
  bold: { fontWeight: '800' },
});

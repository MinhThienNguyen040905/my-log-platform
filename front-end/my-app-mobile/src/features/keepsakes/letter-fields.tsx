import { StyleSheet, View } from 'react-native';
import { AppText, Chip, TextField } from '@/components/ui';
import { HandFont, Palette, Spacing } from '@/constants/theme';
import { formatFullDate } from '@/lib/date';
import { DayPicker } from './day-picker';
import { addDays, addMonths, MAX_MONTHS_AHEAD, OPEN_CHOICES, resolveOpenOn, type OpenChoice } from './open-date';

const MAX_BODY = 5000;

export function LetterTitleField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <TextField label="Tiêu đề phong bì" value={value} onChangeText={onChange} maxLength={100} placeholder="Gửi mình của mùa hè" />;
}

export function LetterBodyField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <View style={styles.group}>
    <TextField label="Lá thư" value={value} onChangeText={onChange} maxLength={MAX_BODY} multiline style={styles.paper}
      placeholder="Bạn muốn nói gì với mình của sau này?" />
    <AppText variant="caption">{value.length.toLocaleString('vi-VN')} / {MAX_BODY.toLocaleString('vi-VN')} ký tự</AppText>
  </View>;
}

/** Khi nào thì mở lá thư. */
export function OpenDateField({ today, choice, customDate, onChange }: {
  today: string; choice: OpenChoice; customDate: string; onChange: (choice: OpenChoice, customDate: string) => void;
}) {
  const openOn = resolveOpenOn(choice, customDate, today);
  return <View style={styles.group}>
    <AppText variant="eyebrow">KHI NÀO THÌ MỞ?</AppText>
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Khi nào thì mở?">
      {OPEN_CHOICES.map((item) => <Chip key={item.value} label={item.label} selected={choice === item.value}
        onPress={() => onChange(item.value, customDate)} />)}
    </View>
    {choice === 'date' ? <DayPicker value={customDate} min={addDays(today, 1)} max={addMonths(today, MAX_MONTHS_AHEAD)}
      onChange={(date) => onChange('date', date)} /> : null}
    <AppText variant="caption">{openOn === null ? 'Bạn mở được ngay khi muốn.'
      : openOn ? `Thư chờ đến ${formatFullDate(openOn)}. Đến ngày, Tổng quan hiện một thẻ nhỏ.`
      : 'Chọn một ngày sau hôm nay, trong vòng 10 năm.'}</AppText>
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // Chặn chiều cao để chữ dài cuộn trong ô, con trỏ không trôi xuống dưới bàn phím.
  paper: { minHeight: 180, maxHeight: 280, textAlignVertical: 'top', backgroundColor: Palette.page, fontFamily: HandFont, fontSize: 20, lineHeight: 30 },
});

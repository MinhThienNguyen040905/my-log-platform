import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Sheet } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatDay, formatTime, toLocalDate } from '@/lib/date';
import type { JournalEntry } from './api';
import { RichDocument } from './rich-document';

type Props = { visible: boolean; entry: JournalEntry; onClose: () => void; onKeepMine: () => void; onUseOther: () => void };

/** Bài đã được sửa ở nơi khác (UC-10): cho xem bản kia trước khi chọn giữ bản nào. Không bản nào bị bỏ khi chưa chọn. */
export function ConflictSheet({ visible, entry, onClose, onKeepMine, onUseOther }: Props) {
  const edited = new Date(entry.updatedAt);
  return <Sheet visible={visible} title="Chọn bản muốn giữ" onClose={onClose}>
    <AppText variant="caption">Bản dưới đây được sửa ở nơi khác lúc {formatTime(edited)}, {formatDay(toLocalDate(edited))}.</AppText>
    <View style={styles.other}>
      <AppText variant="heading">{entry.title || 'Trang không tiêu đề'}</AppText>
      <RichDocument doc={entry.contentJson} />
    </View>
    <AppButton title="Giữ bản đang viết" onPress={onKeepMine} />
    <AppText variant="caption">Khi bạn bấm Lưu nhật ký, bản đang viết sẽ thay bản ở trên.</AppText>
    <AppButton title="Dùng bản ở trên" variant="secondary" onPress={onUseOther} />
  </Sheet>;
}

const styles = StyleSheet.create({
  other: { gap: Spacing.two, padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface },
});

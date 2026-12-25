import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './app-text';
import { IconButton } from './icon-button';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

type Props = {
  visible: boolean; title: string; onClose: () => void; children: ReactNode;
  /** Phủ kín màn hình; nội dung bên trong giữ nguyên trạng thái khi đổi qua lại. */
  full?: boolean;
  /** Nút quay lại của điện thoại, khi khác với đóng. */
  onBack?: () => void;
};

/** Pop-up dạng bottom sheet: chạm nền tối hoặc nút đóng để tắt, tránh bàn phím khi có ô nhập. */
export function Sheet({ visible, title, onClose, children, full, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose} statusBarTranslucent>
    {/* Android (edge-to-edge, Modal statusBarTranslucent) không tự co cửa sổ khi mở bàn phím: cần padding cả hai nền tảng. */}
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      {/* Nền tối chỉ để chạm ra ngoài; screen reader dùng nút đóng trong sheet. */}
      <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose}
        accessible={false} importantForAccessibility="no" accessibilityElementsHidden />
      <View style={[styles.sheet, { backgroundColor: theme.canvas, paddingBottom: insets.bottom + Spacing.three }, full && [styles.full, { paddingTop: insets.top + Spacing.two }]]} accessibilityViewIsModal>
        {full ? null : <View style={styles.handle} />}
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.title}>{title}</AppText>
          <IconButton icon="close" label="Đóng" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, full && styles.grow]}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(17,17,17,0.45)' },
  sheet: { maxHeight: '90%', borderTopLeftRadius: Radius.card + 6, borderTopRightRadius: Radius.card + 6,
    borderWidth: 2, borderBottomWidth: 0, borderColor: Palette.ink, paddingTop: Spacing.two },
  full: { flex: 1, maxHeight: '100%', borderWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  grow: { flexGrow: 1 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: Palette.muted, marginBottom: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.four, paddingRight: Spacing.two },
  title: { flex: 1 },
  body: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});

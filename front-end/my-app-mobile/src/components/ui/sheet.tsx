import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './app-text';
import { IconButton } from './icon-button';
import { Palette, Radius, Spacing } from '@/constants/theme';

type Props = { visible: boolean; title: string; onClose: () => void; children: ReactNode };

/** Pop-up dạng bottom sheet: chạm nền tối hoặc nút đóng để tắt, tránh bàn phím khi có ô nhập. */
export function Sheet({ visible, title, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    {/* Android (edge-to-edge, Modal statusBarTranslucent) không tự co cửa sổ khi mở bàn phím: cần padding cả hai nền tảng. */}
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      {/* Nền tối chỉ để chạm ra ngoài; screen reader dùng nút đóng trong sheet. */}
      <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose}
        accessible={false} importantForAccessibility="no" accessibilityElementsHidden />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + Spacing.three }]} accessibilityViewIsModal>
        <View style={styles.handle} />
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.title}>{title}</AppText>
          <IconButton icon="close" label="Đóng" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(17,17,17,0.45)' },
  sheet: { maxHeight: '90%', backgroundColor: Palette.canvas, borderTopLeftRadius: Radius.card + 6, borderTopRightRadius: Radius.card + 6,
    borderWidth: 2, borderBottomWidth: 0, borderColor: Palette.ink, paddingTop: Spacing.two },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: Palette.muted, marginBottom: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.four, paddingRight: Spacing.two },
  title: { flex: 1 },
  body: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});

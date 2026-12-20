import { StyleSheet, View } from 'react-native';
import { AppText, Chip, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';

type Props = { plan?: 'FREE' | 'PRO'; expiresAt?: string | null };

/** Gói của chính người dùng (spec UC-30). Chỉ hiển thị: gói chưa mở thêm tính năng nào nên không liệt kê quyền lợi. */
export function AccountPlanCard({ plan, expiresAt }: Props) {
  const isPro = plan === 'PRO';
  const detail = !isPro ? 'Bạn đang dùng gói miễn phí.'
    : expiresAt ? `Hiệu lực đến ${new Date(expiresAt).toLocaleDateString('vi-VN')}` : 'Không thời hạn';
  return <PaperCard style={styles.row}>
    <View style={styles.text}>
      <AppText variant="heading">Gói tài khoản</AppText>
      <AppText>{detail}</AppText>
    </View>
    <Chip label={isPro ? 'Pro' : 'Free'} selected={isPro} accessibilityLabel={`Gói ${isPro ? 'Pro' : 'Free'}`}
      style={isPro ? styles.pro : undefined} />
  </PaperCard>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  text: { flex: 1, gap: Spacing.one },
  pro: { backgroundColor: Palette.accent },
});

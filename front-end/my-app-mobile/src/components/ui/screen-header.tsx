import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { IconButton } from './icon-button';
import { Spacing } from '@/constants/theme';

type Props = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** Hiện nút quay lại cho màn mở chồng lên tab. */
  back?: boolean;
  /** Nơi về khi không còn màn trước (mở thẳng bằng link). */
  fallback?: '/journal' | '/dashboard' | '/insights' | '/profile';
  right?: ReactNode;
};

export function ScreenHeader({ eyebrow, title, subtitle, back = false, fallback = '/journal', right }: Props) {
  return <View style={styles.wrap}>
    {back || right ? <View style={styles.bar}>
      {back ? <IconButton icon="arrow-back" label="Quay lại"
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))} /> : <View />}
      {right ? <View style={styles.right}>{right}</View> : null}
    </View> : null}
    {eyebrow ? <AppText variant="eyebrow">{eyebrow}</AppText> : null}
    <AppText variant="display" accessibilityRole="header">{title}</AppText>
    {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two, paddingTop: Spacing.two, paddingBottom: Spacing.three },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -Spacing.two },
  right: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
});

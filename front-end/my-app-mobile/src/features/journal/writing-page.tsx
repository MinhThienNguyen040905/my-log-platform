import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Palette, Spacing } from '@/constants/theme';

/** Trang vở của màn viết (spec UC-08): chỉ có mép trên và đường lề, tràn hết bề ngang nên vùng viết vẫn không bị đóng khung. */
export function WritingPage({ children }: PropsWithChildren) {
  return <View style={styles.page}>
    <Svg width="100%" height={EDGE} viewBox="0 0 390 20" preserveAspectRatio="none">
      <Path d="M-4 24V17Q-2 5 16 4Q150 1 374 3Q392 4 394 17V24Z" fill={Palette.page} stroke={Palette.ink} strokeWidth={2} />
    </Svg>
    <View style={styles.sheet}><View style={styles.margin} pointerEvents="none" />{children}</View>
  </View>;
}

const EDGE = 20;
export const pageStyles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  above: { paddingHorizontal: Spacing.four, paddingTop: Spacing.one, paddingBottom: Spacing.two, gap: Spacing.three },
});
const styles = StyleSheet.create({
  page: { flexGrow: 1 },
  sheet: { flexGrow: 1, gap: Spacing.two, paddingLeft: 38, paddingRight: 20, paddingBottom: Spacing.four, backgroundColor: Palette.page },
  margin: { position: 'absolute', left: 26, top: 0, bottom: 0, width: 1.5, backgroundColor: '#E58A7A88' },
});

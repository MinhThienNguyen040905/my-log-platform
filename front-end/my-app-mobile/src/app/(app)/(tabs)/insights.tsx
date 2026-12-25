import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Screen, TAB_EDGES } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { PatternNotes } from '@/features/insights/pattern-notes';
import { KeepsakesLink } from '@/features/keepsakes/keepsakes-link';
import { SelfCareSection } from '@/features/selfcare/self-care-section';

/** Góc thấu hiểu (spec UC-15 mục 7): note ghim để suy ngẫm, rồi thói quen tuần này và mục tiêu. Số liệu nằm ở Tổng quan. */
export default function InsightsScreen() {
  const userId = useProtectedProfile().profile?.userId;
  /** Đổi khi kế hoạch 3 tuần tạo mục tiêu mới để phần tự chăm sóc tải lại. */
  const [selfCareVersion, setSelfCareVersion] = useState(0);

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <View>
      <AppText variant="handLarge" accessibilityRole="header">Góc thấu hiểu</AppText>
      <AppText variant="caption">Chỗ để nhìn lại, không dùng để chẩn đoán.</AppText>
    </View>
    {userId ? <View key={userId} style={styles.stack}>
      <PatternNotes onPlanStarted={() => setSelfCareVersion((value) => value + 1)} />
      <SelfCareSection key={selfCareVersion} />
      <KeepsakesLink />
    </View> : null}
  </View></Screen>;
}

const styles = StyleSheet.create({ stack: { gap: Spacing.four, paddingBottom: Spacing.three } });

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen, ScreenHeader, TAB_EDGES } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { ThinkingPatternsSection } from '@/features/insights/thinking-patterns-section';
import { MascotPanel } from '@/features/mascot/mascot-panel';
import { SelfCareSection } from '@/features/selfcare/self-care-section';

/** Góc thấu hiểu (spec UC-15 mục 7, spec 06): linh vật, điều mình nhận ra (kiểu suy nghĩ), mục tiêu và thói quen. */
export default function InsightsScreen() {
  const session = useProtectedProfile();
  /** Đổi khi kế hoạch 3 tuần tạo mục tiêu mới để phần tự chăm sóc tải lại. */
  const [selfCareVersion, setSelfCareVersion] = useState(0);

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <ScreenHeader eyebrow="GÓC THẤU HIỂU" title="Nhìn lại chính mình."
      subtitle="Chỗ để suy ngẫm về kiểu suy nghĩ, mục tiêu và thói quen; không dùng để chẩn đoán." />
    <MascotPanel mascot={session.profile?.mascot} variant="insight" />
    <ThinkingPatternsSection onPlanStarted={() => setSelfCareVersion((value) => value + 1)} />
    <SelfCareSection key={selfCareVersion} timezone={session.profile?.timezone || 'Asia/Ho_Chi_Minh'} />
  </View></Screen>;
}

const styles = StyleSheet.create({ stack: { gap: Spacing.four, paddingBottom: Spacing.five } });

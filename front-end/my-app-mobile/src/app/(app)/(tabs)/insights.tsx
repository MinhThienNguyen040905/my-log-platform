import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Screen, ScreenHeader, TAB_EDGES } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { isPatternInsight } from '@/features/insights/evidence';
import { PatternInsightsSection } from '@/features/insights/pattern-insights-section';
import { ReportsSection } from '@/features/insights/reports-section';
import { ThinkingPatternsSection } from '@/features/insights/thinking-patterns-section';
import { MascotPanel } from '@/features/mascot/mascot-panel';
import { listInsights, type Insight } from '@/features/overview/api';
import { SelfCareSection } from '@/features/selfcare/self-care-section';

/**
 * Góc thấu hiểu (spec UC-15 mục 7, spec 06): linh vật, bản nhìn lại tuần/tháng, nhịp 30 ngày, điều mình nhận ra
 * (kiểu suy nghĩ) và mục tiêu, thói quen.
 */
export default function InsightsScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const [insights, setInsights] = useState<Insight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Đổi khi kế hoạch 3 tuần tạo mục tiêu mới để phần tự chăm sóc tải lại. */
  const [selfCareVersion, setSelfCareVersion] = useState(0);
  const loadInsights = useCallback(async () => {
    setLoading(true); setError(null);
    try { setInsights((await listInsights()).items.filter(isPatternInsight)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải góc nhìn.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { if (userId) void loadInsights(); }, [userId, loadInsights]));

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <ScreenHeader eyebrow="GÓC THẤU HIỂU" title="Điều dữ liệu kể lại."
      subtitle="Báo cáo và góc nhìn do máy chủ tính từ nhật ký của bạn; không dùng để chẩn đoán." />
    <MascotPanel mascot={session.profile?.mascot} variant="insight" />
    {userId ? <ReportsSection key={userId} /> : null}
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    <PatternInsightsSection insights={insights} loading={loading} onChanged={() => void loadInsights()} />
    <ThinkingPatternsSection onPlanStarted={() => setSelfCareVersion((value) => value + 1)} />
    <SelfCareSection key={selfCareVersion} timezone={session.profile?.timezone || 'Asia/Ho_Chi_Minh'} />
  </View></Screen>;
}

const styles = StyleSheet.create({ stack: { gap: Spacing.four, paddingBottom: Spacing.five } });

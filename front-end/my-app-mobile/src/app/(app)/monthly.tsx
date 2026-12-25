import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Screen, ScreenHeader } from '@/components/ui';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { MonthlyReports } from '@/features/insights/monthly-reports';
import { getDashboard } from '@/features/overview/api';

/** Nhìn lại tháng (spec UC-15), mở từ kệ sách ở Tổng quan. */
export default function MonthlyScreen() {
  const { profile } = useProtectedProfile();
  const userId = profile?.userId;
  const { report } = useLocalSearchParams<{ report?: string }>();
  const [journalDays, setJournalDays] = useState<number | null>(null);
  const [daysError, setDaysError] = useState(false);
  const loadDays = useCallback(() => {
    setDaysError(false);
    void getDashboard('90d').then((value) => setJournalDays(value.timeline.filter((day) => day.journalCount > 0).length))
      .catch(() => setDaysError(true));
  }, []);
  useFocusEffect(useCallback(() => { if (userId) loadDays(); }, [userId, loadDays]));
  const select = useCallback((id: string) => router.setParams({ report: id }), []);
  return <Screen>
    <ScreenHeader back fallback="/dashboard" eyebrow="TỔNG QUAN" title="Nhìn lại tháng"
      subtitle="Bản nhìn lại lưu số liệu của tháng đã kết thúc, theo múi giờ hồ sơ." />
    {userId ? <MonthlyReports key={userId} timezone={profile.timezone || 'Asia/Ho_Chi_Minh'} journalDays={journalDays}
      daysError={daysError} onRetryDays={loadDays} reportId={report || undefined} onSelect={select} /> : null}
  </Screen>;
}

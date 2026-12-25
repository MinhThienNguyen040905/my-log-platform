import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, IconButton, Screen, SegmentedControl } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { AchievementsBox } from '@/features/keepsakes/achievements-box';
import { refreshAchievements, type Achievements } from '@/features/keepsakes/api';
import { LettersBox } from '@/features/keepsakes/letters-box';
import { WinsBox } from '@/features/keepsakes/wins-box';
import { todayIn } from '@/features/selfcare/habit-days';

type Box = 'letters' | 'wins' | 'achievements';
const BOXES: { value: Box; label: string }[] = [
  { value: 'letters', label: 'Thư' }, { value: 'wins', label: 'Tiến bộ nhỏ' }, { value: 'achievements', label: 'Thành tựu' },
];

/** Hộp lưu giữ (spec 16-keepsakes). */
export default function KeepsakesScreen() {
  const { profile } = useProtectedProfile();
  const userId = profile?.userId;
  return <Screen><View style={styles.stack}>
    <View style={styles.head}>
      <IconButton icon="arrow-back" label="Quay lại" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <AppText variant="handLarge" accessibilityRole="header" style={styles.flex}>Hộp lưu giữ</AppText>
    </View>
    {userId ? <Boxes key={userId} userId={userId} today={todayIn(profile.timezone)} /> : null}
  </View></Screen>;
}

function Boxes({ userId, today }: { userId: string; today: string }) {
  const [box, setBox] = useState<Box>('letters');
  const [achievements, setAchievements] = useState<Achievements | null>(null);
  const [failed, setFailed] = useState(false);
  // Chỉ gọi khi người dùng mở ngăn: mỗi thành tựu mới được máy chủ báo đúng một lần.
  const refresh = () => {
    setFailed(false);
    refreshAchievements().then(setAchievements).catch(() => setFailed(true));
  };
  return <>
    <SegmentedControl accessibilityLabel="Ngăn trong hộp" options={BOXES} value={box}
      onChange={(next) => { setBox(next); if (next === 'achievements') refresh(); }} />
    {box === 'letters' ? <LettersBox userId={userId} today={today} />
      : box === 'wins' ? <WinsBox userId={userId} today={today} />
      : <AchievementsBox data={achievements} failed={failed} onRetry={refresh} />}
  </>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three, paddingBottom: Spacing.four },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, marginLeft: -Spacing.two },
  flex: { flex: 1 },
});

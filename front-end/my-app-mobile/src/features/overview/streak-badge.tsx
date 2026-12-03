import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { getDashboard } from './api';

/**
 * Chuỗi lửa (spec UC-15 mục 7): như huy hiệu "🔥 N ngày liên tục" trên thanh điều hướng web, lấy
 * `currentJournalStreak` từ dashboard. Chuỗi bằng 0 thì mời viết hôm nay; lỗi mạng thì không hiện gì.
 */
export function StreakBadge() {
  const [streak, setStreak] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    getDashboard('7d').then((data) => { if (active) setStreak(data.currentJournalStreak); }).catch(() => {});
    return () => { active = false; };
  }, []));
  if (streak === null) return null;
  const lit = streak > 0;
  return <View style={[styles.badge, lit && styles.lit]} accessible accessibilityRole="text"
    accessibilityLabel={lit ? `${streak} ngày viết liên tục` : 'Chưa có chuỗi ngày viết. Viết hôm nay để bắt đầu'}>
    <Ionicons name={lit ? 'flame' : 'flame-outline'} size={18} color={lit ? '#F97316' : Palette.secondary} />
    <AppText style={styles.text}>{lit ? `${streak} ngày viết liên tục` : 'Viết hôm nay để bắt đầu chuỗi'}</AppText>
  </View>;
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32, paddingHorizontal: 12,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  lit: { backgroundColor: '#FFF7ED' },
  text: { fontSize: 14, fontWeight: '700' },
});

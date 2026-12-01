import { Stack } from 'expo-router';
import { Palette } from '@/constants/theme';

/** Các màn chi tiết (editor, bài viết, báo cáo, cài đặt…) mở chồng lên thanh tab. */
export default function SignedInLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.canvas } }}>
    <Stack.Screen name="(tabs)" />
  </Stack>;
}

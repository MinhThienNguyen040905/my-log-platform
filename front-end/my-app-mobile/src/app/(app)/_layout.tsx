import { Stack } from 'expo-router';
import { useTheme } from '@/providers/ThemeProvider';

/** Các màn chi tiết (editor, bài viết, báo cáo, cài đặt…) mở chồng lên thanh tab. */
export default function SignedInLayout() {
  const theme = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.canvas } }}>
    <Stack.Screen name="(tabs)" />
  </Stack>;
}

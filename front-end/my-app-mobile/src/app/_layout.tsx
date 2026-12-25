import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { HandFont, Palette } from '@/constants/theme';
import { SessionProvider } from '@/providers/SessionProvider';

export default function RootLayout() {
  const [loaded, failed] = useFonts({ [HandFont]: require('@/assets/fonts/PatrickHand-Regular.ttf') });
  // Lỗi nạp font thì vẫn vào app, tiêu đề dùng chữ hệ thống.
  if (!loaded && !failed) return null;
  return <SessionProvider>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.canvas } }} />
  </SessionProvider>;
}

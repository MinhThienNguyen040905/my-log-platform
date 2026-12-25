import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { HandFont } from '@/constants/theme';
import { SessionProvider } from '@/providers/SessionProvider';
import { ThemeProvider, useTheme } from '@/providers/ThemeProvider';

export default function RootLayout() {
  const [loaded, failed] = useFonts({ [HandFont]: require('@/assets/fonts/PatrickHand-Regular.ttf') });
  // Lỗi nạp font thì vẫn vào app, tiêu đề dùng chữ hệ thống.
  if (!loaded && !failed) return null;
  return <SessionProvider>
    <ThemeProvider>
      <StatusBar style="dark" />
      <Navigator />
    </ThemeProvider>
  </SessionProvider>;
}

function Navigator() {
  const theme = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.canvas } }} />;
}

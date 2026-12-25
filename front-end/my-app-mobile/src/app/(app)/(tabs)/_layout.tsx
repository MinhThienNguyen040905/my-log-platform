import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import { useTheme } from '@/providers/ThemeProvider';

type IconName = keyof typeof Ionicons.glyphMap;
/** Thứ tự như yêu cầu (spec UC-09): Tổng quan · Nhật ký · Góc thấu hiểu · Tôi; đăng nhập xong vẫn vào `/journal`. */
const TABS: { name: string; title: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'dashboard', title: 'Tổng quan', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  { name: 'journal', title: 'Nhật ký', icon: 'book-outline', activeIcon: 'book' },
  { name: 'insights', title: 'Góc thấu hiểu', icon: 'bulb-outline', activeIcon: 'bulb' },
  { name: 'profile', title: 'Tôi', icon: 'person-circle-outline', activeIcon: 'person-circle' },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: Palette.ink,
    tabBarInactiveTintColor: Palette.secondary,
    tabBarActiveBackgroundColor: Palette.accent,
    // Tự tính chiều cao để chừa chỗ cho nhãn và thanh cử chỉ / Home indicator.
    tabBarStyle: [styles.bar, { height: 74 + insets.bottom, paddingBottom: insets.bottom + 8 }],
    tabBarLabelPosition: 'below-icon',
    tabBarItemStyle: styles.item,
    tabBarLabelStyle: styles.label,
    sceneStyle: { backgroundColor: theme.canvas },
  }} screenListeners={{ tabPress: () => tapFeedback() }}>
    {TABS.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{
      title: tab.title,
      tabBarAccessibilityLabel: `Tab ${tab.title}`,
      tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? tab.activeIcon : tab.icon} size={size - 2} color={color} />,
    }} />)}
  </Tabs>;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: Palette.surface, borderTopWidth: 2, borderTopColor: Palette.ink, paddingTop: 8, paddingHorizontal: 6 },
  item: { borderRadius: 14, marginHorizontal: 3, overflow: 'hidden', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '700', marginTop: 2 },
});

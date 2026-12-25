import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Rung nhẹ khi chọn hoặc lưu; bỏ qua trên web và khi thiết bị không hỗ trợ. */
export function tapFeedback() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
}

export function successFeedback() {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

const impact = (style: Haptics.ImpactFeedbackStyle) => { if (Platform.OS !== 'web') void Haptics.impactAsync(style).catch(() => {}); };
/** Chơi dịu: bong bóng vỡ rất nhẹ, cục tức mạnh hơn một chút. */
export const popFeedback = () => impact(Haptics.ImpactFeedbackStyle.Light);
export const punchFeedback = () => impact(Haptics.ImpactFeedbackStyle.Medium);

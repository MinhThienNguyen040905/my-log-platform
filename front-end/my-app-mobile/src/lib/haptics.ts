import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Rung nhẹ khi chọn hoặc lưu; bỏ qua trên web và khi thiết bị không hỗ trợ. */
export function tapFeedback() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
}

export function successFeedback() {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

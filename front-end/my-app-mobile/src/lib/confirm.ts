import { Alert, Platform } from 'react-native';

/** Hỏi lại trước một việc khó hoàn tác. `yes`/`no` là chữ trên hai nút. */
export function confirmAction(title: string, message: string, labels: { yes: string; no: string; destructive?: boolean }, action: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title} ${message}`)) action(); return; }
  Alert.alert(title, message, [{ text: labels.no, style: 'cancel' },
    { text: labels.yes, style: labels.destructive ? 'destructive' : 'default', onPress: action }]);
}

/** Báo một việc đã xong mà người dùng cần đọc. */
export function showNotice(title: string, message: string) {
  if (Platform.OS === 'web') { window.alert(`${title}. ${message}`); return; }
  Alert.alert(title, message, [{ text: 'Đã hiểu' }]);
}

export const confirmDelete = (title: string, message: string, action: () => void) =>
  confirmAction(title, message, { yes: 'Xóa vĩnh viễn', no: 'Giữ lại', destructive: true }, action);

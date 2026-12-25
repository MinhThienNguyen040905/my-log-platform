import { Alert, Platform } from 'react-native';

/** Hỏi lại trước khi xóa vĩnh viễn. */
export function confirmDelete(title: string, message: string, action: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title} ${message}`)) action(); return; }
  Alert.alert(title, message, [{ text: 'Giữ lại', style: 'cancel' }, { text: 'Xóa vĩnh viễn', style: 'destructive', onPress: action }]);
}

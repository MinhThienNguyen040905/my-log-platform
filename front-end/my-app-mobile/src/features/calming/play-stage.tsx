import type { ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

type Props = {
  label: string; hint: string; children: ReactNode;
  onLayout: (width: number, height: number) => void;
  /** Mỗi ngón tay chạm xuống là một lần, tọa độ tính trong khung. */
  onTouch: (x: number, y: number) => void;
  /** Trình đọc màn hình kích hoạt. */
  onActivate: () => void;
};

/** Khung nhận chạm của hai trò: phản hồi ngay khi ngón tay đặt xuống và nhận được nhiều ngón. */
export function PlayStage({ label, hint, children, onLayout, onTouch, onActivate }: Props) {
  return <View accessible accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
    accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={onActivate}
    onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => onLayout(layout.width, layout.height)}
    onStartShouldSetResponder={() => true}
    onResponderStart={({ nativeEvent }) => { for (const touch of nativeEvent.changedTouches) onTouch(touch.locationX, touch.locationY); }}
    style={StyleSheet.absoluteFill}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>{children}</View>
  </View>;
}

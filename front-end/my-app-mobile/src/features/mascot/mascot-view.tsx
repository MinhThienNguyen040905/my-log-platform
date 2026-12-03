import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { MASCOT_ART } from './generated';
import type { MascotExpression, MascotId } from './mascots';

export type MascotViewProps = { id: MascotId; mood: MascotExpression; size: number; label: string };

/** CSS chung: nền trong suốt, SVG lấp đầy khung; tắt chuyển động khi người dùng bật giảm chuyển động. */
export function mascotDocument(id: MascotId, mood: MascotExpression, reduced: boolean) {
  const art = MASCOT_ART[id];
  const still = reduced ? '*{animation:none!important;transition:none!important}' : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;height:100%}svg{width:100%!important;height:100%!important;display:block}${art.css}${still}</style>
</head><body>${art.svg.replace('<svg ', `<svg data-mood="${mood}" `)}</body></html>`;
}

/**
 * Linh vật dùng đúng SVG + CSS của web (sinh bởi scripts/generate-mascots.mjs), hiển thị trong WebView.
 * Đổi biểu cảm bằng cách đặt lại `data-mood` để CSS tự chuyển cảnh, không tải lại trang.
 */
export function MascotView({ id, mood, size, label }: MascotViewProps) {
  const reduced = useReducedMotion();
  const web = useRef<WebView>(null);
  const [initialMood] = useState(mood);
  const html = useMemo(() => mascotDocument(id, initialMood, reduced), [id, initialMood, reduced]);
  const setMood = `document.querySelector('svg')&&document.querySelector('svg').setAttribute('data-mood','${mood}');true;`;
  useEffect(() => { web.current?.injectJavaScript(setMood); }, [setMood]);
  return <View style={[styles.frame, { width: size, height: size * 1.05 }]} pointerEvents="none"
    accessible accessibilityRole="image" accessibilityLabel={label}>
    <WebView ref={web} source={{ html }} originWhitelist={['*']} scrollEnabled={false} bounces={false}
      overScrollMode="never" showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
      onLoadEnd={() => web.current?.injectJavaScript(setMood)}
      importantForAccessibility="no-hide-descendants" style={styles.web} containerStyle={styles.web} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  web: { flex: 1, backgroundColor: 'transparent' },
});

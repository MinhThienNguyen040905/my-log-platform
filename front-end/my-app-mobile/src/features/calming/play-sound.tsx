import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { TONE_SCRIPT, type PlaySound, type PlayTone } from './play-sound-script';

const HTML = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${TONE_SCRIPT}window.mylogTone.start();</script></body></html>`;

/**
 * Tiếng nhỏ của Chơi dịu, tạo ngay trên máy trong một WebView ẩn như Nhạc dịu. Tắt sẵn; WebView chỉ có khi đang bật.
 * Không đặt `opacity` cho khung chứa WebView (xem ambient-player.tsx).
 */
export function usePlaySound(): PlaySound {
  const web = useRef<WebView>(null);
  const [on, setOn] = useState(false);
  const toggle = useCallback(() => setOn((value) => !value), []);
  const play = useCallback<PlayTone>((...tone) => {
    web.current?.injectJavaScript(`window.mylogTone && window.mylogTone.play(${tone.map(Number).join(',')});true;`);
  }, []);
  const host = on ? <View style={styles.offscreen} pointerEvents="none" importantForAccessibility="no-hide-descendants">
    <WebView ref={web} source={{ html: HTML }} originWhitelist={['*']} mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback javaScriptEnabled />
  </View> : null;
  return { host, on, toggle, play };
}

const styles = StyleSheet.create({ offscreen: { position: 'absolute', width: 2, height: 2, left: -1000, top: -1000 } });

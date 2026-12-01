import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { AMBIENT_SCRIPT } from './ambient-script';

const HTML = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${AMBIENT_SCRIPT}</script></body></html>`;

export type AmbientPlayer = {
  /** Phần tử ẩn phải nằm trong cây giao diện khi phát; rời màn hình là tắt tiếng. */
  host: React.ReactNode;
  playing: string | null;
  play: (trackId: string) => void;
  stop: () => void;
};

const playScript = (trackId: string) => `window.mylogAmbient && window.mylogAmbient.play(${JSON.stringify(trackId)});true;`;

/**
 * Âm thanh dịu tổng hợp bằng Web Audio — đúng code của web (scripts/generate-ambient.mjs) — chạy trong
 * một WebView ẩn. Không tự phát: WebView chỉ được tạo ở lần bấm phát đầu tiên. Không đặt `opacity` cho
 * khung chứa WebView: trên Android, WebView trong view trong suốt có thể làm đen cả màn hình.
 */
export function useAmbientPlayer(): AmbientPlayer {
  const web = useRef<WebView>(null);
  const pending = useRef<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const play = useCallback((trackId: string) => {
    setPlaying(trackId);
    if (!mounted) { pending.current = trackId; setMounted(true); return; }
    web.current?.injectJavaScript(playScript(trackId));
  }, [mounted]);
  const stop = useCallback(() => {
    pending.current = null;
    web.current?.injectJavaScript('window.mylogAmbient && window.mylogAmbient.stop();true;');
    setPlaying(null);
  }, []);
  const host = mounted ? <View style={styles.offscreen} pointerEvents="none" importantForAccessibility="no-hide-descendants">
    <WebView ref={web} source={{ html: HTML }} originWhitelist={['*']} mediaPlaybackRequiresUserAction={false}
      allowsInlineMediaPlayback javaScriptEnabled
      onLoadEnd={() => { if (pending.current) { web.current?.injectJavaScript(playScript(pending.current)); pending.current = null; } }} />
  </View> : null;
  return { host, playing, play, stop };
}

const styles = StyleSheet.create({ offscreen: { position: 'absolute', width: 2, height: 2, left: -1000, top: -1000 } });

import { useReducedMotion } from 'react-native-reanimated';
import { MASCOT_ART } from './generated';
import type { MascotViewProps } from './mascot-view';

/** Bản Expo web: chèn thẳng SVG + CSS của linh vật (react-native-webview không chạy trên web). */
export function MascotView({ id, mood, size, label }: MascotViewProps) {
  const reduced = useReducedMotion();
  const art = MASCOT_ART[id];
  const still = reduced ? '*{animation:none!important;transition:none!important}' : '';
  const html = `<style>${art.css}${still}</style>${art.svg.replace('<svg ', `<svg data-mood="${mood}" style="width:100%;height:100%;display:block" `)}`;
  return <div role="img" aria-label={label} style={{ width: size, height: size * 1.05 }} dangerouslySetInnerHTML={{ __html: html }} />;
}

import { StyleSheet, Text, type TextProps } from 'react-native';
import { Fonts, Palette } from '@/constants/theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'reading' | 'eyebrow' | 'caption';
export function AppText({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  return <Text {...props} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
  base: { color: Palette.ink, includeFontPadding: false },
  display: { fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -1.2 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  /** Nội dung nhật ký: serif, dòng thoáng cho đoạn tiếng Việt dài. */
  reading: { fontSize: 18, lineHeight: 30, fontFamily: Fonts?.serif },
  eyebrow: { fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 1 },
  caption: { fontSize: 13, lineHeight: 19, color: Palette.secondary },
});

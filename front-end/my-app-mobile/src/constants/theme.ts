import { Platform } from 'react-native';

/** Màu cố định. Nền, giấy, kệ, note và biểu đồ đổi theo theme: `useTheme()` với `constants/themes.ts`. */
export const Palette = {
  surface: '#FFFFFF', ink: '#111111', accent: '#B7FF32',
  /** Trang sách và giấy viết thư. */
  page: '#FFFAF0', muted: '#D9D7D2', secondary: '#4D4D49', danger: '#B42318',
} as const;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  // Georgia thiếu chữ tiếng Việt dựng sẵn (ví dụ "ề") nên dấu bị tách; dùng font serif có đủ tiếng Việt.
  web: { sans: 'system-ui', serif: "'Noto Serif', 'Times New Roman', serif", rounded: 'system-ui', mono: 'monospace' },
});

/** Chữ viết tay cho tiêu đề (Patrick Hand, có đủ tiếng Việt), nạp trong `app/_layout.tsx`. Không giả đậm. */
export const HandFont = 'PatrickHand';

/** Ghim của note ở Góc thấu hiểu. */
export const Pin = { head: '#FF6B6B', shade: '#C93F3F' } as const;

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const Radius = { control: 14, card: 18, paper: 8 } as const;
export const Border = { width: 2, color: Palette.ink } as const;
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

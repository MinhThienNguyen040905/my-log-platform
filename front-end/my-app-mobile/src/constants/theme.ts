import { Platform } from 'react-native';

export const Palette = {
  canvas: '#F5F5F3', surface: '#FFFFFF', ink: '#111111', accent: '#B7FF32',
  paper: '#F3EBDD', muted: '#D9D7D2', secondary: '#4D4D49', danger: '#B42318',
} as const;

export const Colors = {
  light: {
    text: Palette.ink, background: Palette.canvas, backgroundElement: Palette.surface,
    backgroundSelected: Palette.paper, textSecondary: Palette.secondary,
  },
  dark: {
    text: '#F5F5F3', background: '#1B1B1A', backgroundElement: '#292927',
    backgroundSelected: '#393931', textSecondary: '#D1D1C9',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  // Georgia thiếu chữ tiếng Việt dựng sẵn (ví dụ "ề") nên dấu bị tách; dùng font serif có đủ tiếng Việt.
  web: { sans: 'system-ui', serif: "'Noto Serif', 'Times New Roman', serif", rounded: 'system-ui', mono: 'monospace' },
});

/** Chữ viết tay cho tiêu đề (Patrick Hand, có đủ tiếng Việt), nạp trong `app/_layout.tsx`. Không giả đậm. */
export const HandFont = 'PatrickHand';

/** Kệ sách và biểu đồ của theme Giấy mực; giá trị theo `front-end/THEME_PALETTES.md` và `globals.css` của web. */
export const Shelf = {
  background: '#F3EBDD', text: '#111111', board: '#111111', page: '#FFFAF0',
  chartMood: '#466800', chartStress: '#8433C4',
  covers: [
    { background: '#FFFFFF', text: '#111111' }, { background: '#D9D7D2', text: '#111111' },
    { background: '#111111', text: '#FFFAF0' }, { background: '#FBF6EA', text: '#111111' },
    { background: '#BDB8AD', text: '#111111' }, { background: '#3A3833', text: '#FFFAF0' },
  ],
} as const;

/** Giấy note ghim ở Góc thấu hiểu (`--theme-note-*` của web) và màu ghim. */
export const Notes = { papers: ['#F3EBDD', '#FFFFFF', '#E5E2E1'], pin: '#FF6B6B', pinShade: '#C93F3F' } as const;

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const Radius = { control: 14, card: 18, paper: 8 } as const;
export const Border = { width: 2, color: Palette.ink } as const;
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

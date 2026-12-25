/**
 * Màu giao diện (spec UC-04). Giá trị trùng `[data-theme]` trong `globals.css` của web, có test đối chiếu;
 * vai trò từng màu: `front-end/THEME_PALETTES.md`. Viền, chữ, lime và màu cảm xúc không đổi theo theme (`Palette`).
 */
export const THEMES = ['paper', 'moss', 'night'] as const;
export type ThemeName = (typeof THEMES)[number];
export type ThemeColors = {
  canvas: string; paper: string;
  shelf: string; onShelf: string; board: string;
  /** Đã hoàn thành: ngày thói quen, ô mục tiêu, thanh tiến độ. */
  done: string;
  chartMood: string; chartStress: string;
  notes: readonly [string, string, string];
  covers: readonly { background: string; text: string }[];
};

const INK = '#111111', PAGE = '#FFFAF0';
const cover = (background: string, text = INK) => ({ background, text });

export const THEME_COLORS: Record<ThemeName, ThemeColors> = {
  paper: {
    canvas: '#F5F5F3', paper: '#F3EBDD', shelf: '#F3EBDD', onShelf: INK, board: INK, done: '#B7FF32',
    chartMood: '#466800', chartStress: '#8433C4', notes: ['#F3EBDD', '#FFFFFF', '#E5E2E1'],
    covers: [cover('#FFFFFF'), cover('#D9D7D2'), cover(INK, PAGE), cover('#FBF6EA'), cover('#BDB8AD'), cover('#3A3833', PAGE)],
  },
  moss: {
    canvas: '#F6F3EA', paper: '#F3EBDD', shelf: '#2F4F3A', onShelf: PAGE, board: '#C9A876', done: '#A9CB8E',
    chartMood: '#3E6B35', chartStress: '#B4532F', notes: ['#F6E3A1', '#F4CDBC', '#DCE8CF'],
    covers: [cover('#F3EBDD'), cover('#8FB08A'), cover('#E9A98F'), cover('#DCE8CF'), cover('#F2D58A'), cover('#527854', PAGE)],
  },
  night: {
    canvas: '#F2F5F9', paper: '#F5E6C4', shelf: '#22344F', onShelf: PAGE, board: '#B59B7A', done: '#A9C8F5',
    chartMood: '#2559A6', chartStress: '#B8562F', notes: ['#F8E3A3', '#F7D2C0', '#D6E5FA'],
    covers: [cover('#A9C8F5'), cover('#F5E6C4'), cover('#5F88C9'), cover('#D6E5FA'), cover('#F2B79B'), cover('#88AEE0')],
  },
};

/** Giá trị lạ hoặc thiếu (backend cũ) đọc thành mặc định. */
export const toTheme = (value: string | null | undefined): ThemeName => THEMES.find((theme) => theme === value) ?? 'paper';

import { createContext, useContext, useState } from 'react';
import { THEME_COLORS, toTheme, type ThemeColors, type ThemeName } from '@/constants/themes';
import { getProfile, updateProfile, type Profile } from '@/features/user/api';
import { ApiError } from '@/lib/api/client';
import { useSession } from './SessionProvider';

type ThemeContextValue = {
  name: ThemeName; colors: ThemeColors; saving: boolean;
  /** Đổi màu ngay rồi lưu vào hồ sơ; lưu hỏng thì trả lại màu cũ và ném lỗi. */
  choose: (theme: ThemeName) => Promise<void>;
};
const ThemeContext = createContext<ThemeContextValue>({
  name: 'paper', colors: THEME_COLORS.paper, saving: false, choose: async () => {},
});

async function save(profile: Profile, theme: ThemeName) {
  try { return await updateProfile(profile, { theme }); }
  catch (cause) {
    // Hồ sơ vừa đổi ở thiết bị khác: chỉ gửi riêng màu nên lưu lại trên bản mới nhất là an toàn.
    if (!(cause instanceof ApiError && cause.status === 409)) throw cause;
    return updateProfile(await getProfile(), { theme });
  }
}

/** Màu theo hồ sơ đang đăng nhập; chưa đăng nhập thì dùng Giấy mực. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { profile, setProfile } = useSession();
  const [pending, setPending] = useState<ThemeName | null>(null);
  const saved = toTheme(profile?.theme);
  const name = pending ?? saved;
  const choose = async (theme: ThemeName) => {
    if (!profile || pending || theme === saved) return;
    setPending(theme);
    try {
      const latest = await save(profile, theme);
      setProfile(latest);
      if (toTheme(latest.theme) !== theme) throw new Error('Máy chủ chưa hỗ trợ đổi màu.');
    } finally { setPending(null); }
  };
  return <ThemeContext.Provider value={{ name, colors: THEME_COLORS[name], saving: pending !== null, choose }}>{children}</ThemeContext.Provider>;
}

export const useThemeChoice = () => useContext(ThemeContext);
/** Các màu đổi theo theme; màu cố định nằm ở `Palette`. */
export const useTheme = () => useContext(ThemeContext).colors;

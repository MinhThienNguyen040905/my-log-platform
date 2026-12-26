import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, refreshSession, clearSession, setSessionClearedListener, type AuthTokens } from '@/lib/api/client';
import { showNotice } from '@/lib/confirm';
import { getProfile, type Profile } from '@/features/user/api';
import { login, logout } from '@/features/auth/api';
import { clearDeletionNotice, rememberDeletionNotice } from '@/features/auth/deletion-notice';
import { signInWithGoogle } from '@/features/auth/google-sign-in';
import { clearDrafts, clearOtherDrafts } from '@/features/journal/drafts';

type SessionState = { status: 'loading' | 'guest' | 'authenticated' | 'error'; profile: Profile | null; error: string | null };
type SessionContextValue = SessionState & {
  reload: () => Promise<void>; signIn: (email: string, password: string) => Promise<Profile>;
  /** Null when the user closed the Google account picker. */
  signInGoogle: () => Promise<Profile | null>;
  signOut: () => Promise<void>;
  /** Tài khoản vừa đóng để chờ xóa (UC-23): bỏ phiên trên máy, màn đăng nhập báo ngày xóa. */
  closeAccount: (scheduledFor: string) => Promise<void>;
  setProfile: (profile: Profile) => void;
};
const SessionContext = createContext<SessionContextValue | null>(null);

/** Hồ sơ của người vừa đăng nhập; bản nháp của tài khoản khác trên máy này bị xóa. */
async function openProfile(tokens: AuthTokens): Promise<Profile> {
  clearDeletionNotice();
  // Báo trước khi tải hồ sơ: yêu cầu xóa đã hủy ở máy chủ dù bước sau có lỗi mạng.
  if (tokens.deletionCancelled) showNotice('Yêu cầu xóa tài khoản đã được hủy', 'Tài khoản và dữ liệu của bạn vẫn còn nguyên.');
  const profile = await getProfile();
  await clearOtherDrafts(profile.userId).catch(() => {});
  return profile;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading', profile: null, error: null });
  useEffect(() => {
    // Phiên hết hạn hoặc bị thu hồi từ máy khác: giữ bài viết dở (theo người dùng, trong SecureStore) để đăng nhập lại còn thấy.
    setSessionClearedListener(() => { setState({ status: 'guest', profile: null, error: null }); });
    return () => setSessionClearedListener(null);
  }, []);
  const reload = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading', error: null }));
    try {
      const token = await refreshSession();
      if (!token) { setState({ status: 'guest', profile: null, error: null }); return; }
      const profile = await getProfile();
      setState({ status: 'authenticated', profile, error: null });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearSession();
        setState({ status: 'guest', profile: null, error: null });
      } else {
        setState({ status: 'error', profile: null, error: error instanceof Error ? error.message : 'Không thể tải phiên.' });
      }
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void reload(), 0);
    return () => clearTimeout(timer);
  }, [reload]);

  // Mở lại app từ nền: lấy hồ sơ mới nhất để màu giao diện, linh vật, tên đổi ở thiết bị khác theo sang đây. Lỗi thì giữ bản đang có.
  const signedIn = state.status === 'authenticated';
  useEffect(() => {
    if (!signedIn) return undefined;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      getProfile().then((latest) => setState((current) => (current.status === 'authenticated' && current.profile?.userId === latest.userId
        && latest.version > current.profile.version ? { ...current, profile: latest } : current))).catch(() => {});
    });
    return () => subscription.remove();
  }, [signedIn]);

  const signIn = async (email: string, password: string) => {
    const profile = await openProfile(await login(email, password));
    setState({ status: 'authenticated', profile, error: null });
    return profile;
  };
  const signInGoogle = async () => {
    const tokens = await signInWithGoogle();
    if (!tokens) return null;
    const profile = await openProfile(tokens);
    setState({ status: 'authenticated', profile, error: null });
    return profile;
  };
  const signOut = async () => {
    try { await logout(); }
    finally { try { await clearDrafts(); }
      finally { setState({ status: 'guest', profile: null, error: null }); } }
  };
  const closeAccount = async (scheduledFor: string) => {
    rememberDeletionNotice(scheduledFor);
    try { await clearSession(); }
    finally { setState({ status: 'guest', profile: null, error: null }); }
  };
  const value = useMemo(() => ({ ...state, reload, signIn, signInGoogle, signOut, closeAccount,
    setProfile: (profile: Profile) => setState({ status: 'authenticated', profile, error: null }) }), [state, reload]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, refreshSession, clearSession, setSessionClearedListener } from '@/lib/api/client';
import { getProfile, type Profile } from '@/features/user/api';
import { login, logout } from '@/features/auth/api';
import { signInWithGoogle } from '@/features/auth/google-sign-in';
import { clearDrafts, clearOtherDrafts } from '@/features/journal/drafts';

type SessionState = { status: 'loading' | 'guest' | 'authenticated' | 'error'; profile: Profile | null; error: string | null };
type SessionContextValue = SessionState & {
  reload: () => Promise<void>; signIn: (email: string, password: string) => Promise<Profile>;
  /** Null when the user closed the Google account picker. */
  signInGoogle: () => Promise<Profile | null>;
  signOut: () => Promise<void>; setProfile: (profile: Profile) => void;
};
const SessionContext = createContext<SessionContextValue | null>(null);

/** Hồ sơ của người vừa đăng nhập; bản nháp của tài khoản khác trên máy này bị xóa. */
async function openProfile(): Promise<Profile> {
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
    await login(email, password);
    const profile = await openProfile();
    setState({ status: 'authenticated', profile, error: null });
    return profile;
  };
  const signInGoogle = async () => {
    if (!(await signInWithGoogle())) return null;
    const profile = await openProfile();
    setState({ status: 'authenticated', profile, error: null });
    return profile;
  };
  const signOut = async () => {
    try { await logout(); }
    finally { try { await clearDrafts(); }
      finally { setState({ status: 'guest', profile: null, error: null }); } }
  };
  const value = useMemo(() => ({ ...state, reload, signIn, signInGoogle, signOut,
    setProfile: (profile: Profile) => setState({ status: 'authenticated', profile, error: null }) }), [state, reload]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Screen, ScreenHeader, StatusView, TAB_EDGES, TextField } from '@/components/ui';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { hasDrafts } from '@/features/journal/drafts';
import { KeepsakesLink } from '@/features/keepsakes/keepsakes-link';
import { MascotPicker } from '@/features/mascot/mascot-picker';
import { updateProfile } from '@/features/user/api';
import { Palette, Spacing } from '@/constants/theme';
import { confirmAction } from '@/lib/confirm';
import { ThemePicker } from '@/features/user/theme-picker';
import { ProfileAvatarCard } from '@/features/user/profile-avatar-card';

export default function ProfileScreen() {
  const session = useProtectedProfile();
  const profile = session.profile;
  const userId = profile?.userId;
  const profileDisplayName = profile?.displayName;
  const profilePenName = profile?.penName;
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [penName, setPenName] = useState(profile?.penName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { setDisplayName(profileDisplayName ?? ''); setPenName(profilePenName ?? ''); }, 0);
    return () => clearTimeout(timer);
  }, [userId, profileDisplayName, profilePenName]);
  const save = async () => {
    if (!profile) return;
    setBusy(true); setError(null);
    try {
      const latest = await updateProfile(profile, { displayName: displayName.trim(), penName: penName.trim() });
      session.setProfile(latest);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể lưu hồ sơ.'); }
    finally { setBusy(false); }
  };
  /** Còn bài viết dở thì hỏi trước: đăng xuất xóa bản nháp trên máy. */
  const askSignOut = async () => {
    if (!userId || !await hasDrafts(userId).catch(() => false)) { await signOut(); return; }
    confirmAction('Đăng xuất?', 'Bạn còn bài viết dở chưa lưu. Đăng xuất sẽ xóa bài dở đó khỏi máy này.',
      { yes: 'Đăng xuất', no: 'Ở lại', destructive: true }, () => void signOut());
  };
  const signOut = async () => {
    setBusy(true); setError(null);
    try { await session.signOut(); router.replace('/'); }
    catch { router.replace('/'); }
    finally { setBusy(false); }
  };
  if (!profile) return <Screen><StatusView title="Đang tải hồ sơ" message={session.error ?? undefined}
    onRetry={() => void session.reload()} /></Screen>;
  return <Screen edges={TAB_EDGES}>
    <ScreenHeader eyebrow="TÀI KHOẢN" title="Hồ sơ của bạn." />
    <View style={styles.keepsakes}><KeepsakesLink /></View>
    <ProfileAvatarCard key={profile.userId} profile={profile} onChange={session.setProfile} disabled={busy} />
    <PaperCard style={styles.card}>
      <TextField label="Tên hiển thị" value={displayName} onChangeText={setDisplayName} maxLength={120} />
      <TextField label="Bút danh" value={penName} onChangeText={setPenName} maxLength={120} />
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
      <AppButton title="Lưu hồ sơ" loading={busy} onPress={() => void save()} />
    </PaperCard>
    <PaperCard style={styles.card}><ThemePicker /></PaperCard>
    <PaperCard style={styles.card}>
      <MascotPicker value={profile.mascot}
        onChange={async (choice) => { session.setProfile(await updateProfile(profile, { mascot: choice })); }} />
    </PaperCard>
    <View style={styles.actions}>
      <AppButton title="Cài đặt, quyền riêng tư và góp ý" variant="secondary" onPress={() => router.push('/settings')} />
      <AppButton title="Đăng xuất" variant="secondary" disabled={busy} onPress={() => void askSignOut()} />
    </View>
  </Screen>;
}
const styles = StyleSheet.create({
  card: { gap: Spacing.three, marginBottom: Spacing.four }, keepsakes: { marginBottom: Spacing.four }, actions: { marginBottom: Spacing.four },
  error: { color: Palette.danger } });

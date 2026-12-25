import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import { getProfile, type Profile } from './api';
import { avatarError, pickAvatar, releaseAvatarPreview, saveAvatar } from './avatar-api';
import { useTheme } from '@/providers/ThemeProvider';

export function ProfileAvatarCard({ profile, onChange, disabled = false }: {
  profile: Profile; onChange: (next: Profile) => void; disabled?: boolean;
}) {
  const theme = useTheme();
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef(false);
  useEffect(() => () => { if (preview) releaseAvatarPreview(preview); }, [preview]);

  const choose = async () => {
    if (pending.current || disabled) return;
    pending.current = true; setBusy(true); setError(null); setMessage(null);
    try { const uri = await pickAvatar(); if (uri) setPreview(uri); }
    catch (cause) { setError(avatarError(cause)); }
    finally { pending.current = false; setBusy(false); }
  };
  const save = async (remove = false) => {
    if (pending.current || disabled || (!remove && !preview)) return;
    pending.current = true; setBusy(true); setError(null); setMessage(null);
    try {
      onChange(await saveAvatar(profile, remove ? null : preview));
      setPreview(null); setMessage(remove ? 'Đã trở về ảnh mặc định.' : 'Đã cập nhật ảnh đại diện.');
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setPreview(null);
        try { onChange(await getProfile()); } catch { /* Keep the conflict error for retry. */ }
      }
      setError(avatarError(cause));
    } finally { pending.current = false; setBusy(false); }
  };
  const uri = preview || profile.avatarUrl;
  return <PaperCard style={styles.card}>
    <AppText variant="heading">Ảnh đại diện</AppText>
    <View style={styles.preview}>
      {uri ? <Image source={{ uri }} style={styles.image} accessibilityLabel="Ảnh đại diện của bạn" />
        : <View style={[styles.image, styles.fallback, { backgroundColor: theme.paper }]} accessibilityLabel="Chưa có ảnh đại diện">
          <AppText variant="heading">{(profile.displayName || profile.penName || 'Bạn').slice(0, 1).toUpperCase()}</AppText>
        </View>}
      <AppText variant="caption" style={styles.hint}>Chọn ảnh từ thư viện. Ảnh được lưu riêng tư và cắt vuông 256×256.</AppText>
    </View>
    <AppButton title="Chọn ảnh đại diện" variant="secondary" disabled={busy || disabled} onPress={() => void choose()} />
    {preview ? <>
      <AppButton title="Lưu ảnh đại diện" loading={busy} disabled={disabled} onPress={() => void save()} />
      <AppButton title="Hủy chọn ảnh" variant="secondary" disabled={busy || disabled} onPress={() => setPreview(null)} />
    </> : profile.avatarUrl ? <AppButton title="Xóa ảnh đại diện" variant="secondary" loading={busy} disabled={disabled} onPress={() => void save(true)} /> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {message ? <AppText accessibilityLiveRegion="polite">{message}</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three, marginBottom: Spacing.four },
  preview: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  image: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: Palette.ink },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  hint: { flex: 1 },
  error: { color: Palette.danger },
});

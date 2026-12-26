import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Sheet, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { DELETE_PHRASE, isDeletePhrase } from '@/features/auth/deletion-notice';
import { clearUserDrafts } from '@/features/journal/drafts';
import { clearKeepsakeDrafts } from '@/features/keepsakes/use-draft';
import { useSession } from '@/providers/SessionProvider';
import { deletionErrorMessage, requestAccountDeletion } from './api';
import { forgetExport } from './export-api';

const STEPS = ['Tài khoản đóng ngay và mọi thiết bị bị đăng xuất.', 'Bài viết dở chưa lưu trên máy này bị xóa ngay.',
  'Trong 7 ngày, chỉ cần đăng nhập lại là yêu cầu tự hủy.',
  'Sau 7 ngày, tài khoản, nhật ký và ảnh bị xóa vĩnh viễn, không khôi phục được. Nếu muốn giữ một bản sao, hãy tạo bản xuất dữ liệu trước.'];

/** Xóa tài khoản (spec UC-23): đóng ngay, xóa sau 7 ngày, đăng nhập lại thì hủy. Xác nhận như "Bắt đầu lại". */
export function DeleteAccountCard({ userId, hasPassword }: { userId: string; hasPassword: boolean }) {
  const { closeAccount } = useSession();
  const [open, setOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = understood && isDeletePhrase(phrase) && (!hasPassword || password.length > 0);

  const close = () => {
    if (busy) return;
    setOpen(false); setUnderstood(false); setPhrase(''); setPassword(''); setError(null);
  };
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true); setError(null);
    try {
      const { scheduledFor } = await requestAccountDeletion(hasPassword ? password : null);
      // Lỗi khi dọn máy không được giữ người dùng lại trong một phiên đã bị thu hồi.
      clearKeepsakeDrafts();
      await Promise.all([clearUserDrafts(userId), forgetExport(userId)]).catch(() => {});
      setOpen(false);
      await closeAccount(scheduledFor);
    } catch (cause) { setError(deletionErrorMessage(cause)); setBusy(false); }
  };

  return <PaperCard style={[styles.stack, styles.danger]}>
    <AppText variant="heading">Xóa tài khoản</AppText>
    <AppText>Xóa hẳn tài khoản cùng toàn bộ nhật ký và dữ liệu của bạn. Bạn có 7 ngày để đổi ý.</AppText>
    <AppButton title="Xóa tài khoản" variant="secondary" onPress={() => setOpen(true)} />
    <Sheet visible={open} title="Xóa tài khoản của bạn?" onClose={close}>
      <View style={styles.list}>{STEPS.map((step) => <AppText key={step}>• {step}</AppText>)}</View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: understood }} disabled={busy}
        onPress={() => setUnderstood(!understood)} style={styles.check}>
        <View style={[styles.box, understood && styles.checked]} />
        <AppText style={styles.flex}>Tôi hiểu sau 7 ngày dữ liệu sẽ mất vĩnh viễn.</AppText>
      </Pressable>
      <TextField label={`Gõ ${DELETE_PHRASE} để xác nhận`} value={phrase} onChangeText={setPhrase}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" editable={!busy} />
      {hasPassword
        ? <TextField label="Mật khẩu hiện tại" secureTextEntry autoComplete="current-password" autoCapitalize="none"
            value={password} onChangeText={setPassword} editable={!busy} />
        : <AppText variant="caption">Tài khoản đăng nhập bằng Google: cần đăng nhập lại trong vòng 10 phút trước khi xóa.</AppText>}
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
      <AppButton title="Xóa tài khoản sau 7 ngày" loading={busy} disabled={!ready} onPress={() => void submit()} />
      <AppButton title="Giữ tài khoản" variant="secondary" disabled={busy} onPress={close} />
    </Sheet>
  </PaperCard>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  danger: { borderColor: Palette.danger },
  list: { gap: Spacing.one },
  check: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  box: { width: 24, height: 24, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  checked: { backgroundColor: Palette.accent },
  flex: { flex: 1 },
  error: { color: Palette.danger, fontWeight: '700' },
});

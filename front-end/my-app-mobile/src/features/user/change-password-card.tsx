import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { changePassword, changePasswordErrorMessage, passwordContainsEmail } from './api';

type Props = { canChangePassword: boolean; email?: string | null; onChanged?: () => void };

/** Đổi mật khẩu khi đã đăng nhập (spec UC-03). Tài khoản chỉ Google chỉ thấy lời giải thích. */
export function ChangePasswordCard({ canChangePassword, email, onChanged }: Props) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  if (!canChangePassword) return <PaperCard style={styles.stack}>
    <AppText variant="heading">Mật khẩu</AppText>
    <AppText>Tài khoản này đăng nhập bằng Google nên không có mật khẩu riêng để đổi.</AppText>
  </PaperCard>;

  const bytes = new TextEncoder().encode(next).length;
  const lengthOk = bytes >= 12 && bytes <= 72;
  const matches = next.length > 0 && next === confirm;
  const hasEmail = passwordContainsEmail(next, email);
  const ready = current.length > 0 && lengthOk && matches && !hasEmail && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true); setStatus(null);
    try {
      await changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      setStatus({ ok: true, text: 'Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.' });
      onChanged?.();
    } catch (cause) { setStatus({ ok: false, text: changePasswordErrorMessage(cause) }); }
    finally { setBusy(false); }
  };

  return <PaperCard style={styles.stack}>
    <AppText variant="heading">Đổi mật khẩu</AppText>
    <TextField label="Mật khẩu hiện tại" secureTextEntry autoComplete="current-password" textContentType="password"
      autoCapitalize="none" value={current} onChangeText={setCurrent} />
    <TextField label="Mật khẩu mới" secureTextEntry autoComplete="new-password" textContentType="newPassword"
      autoCapitalize="none" value={next} onChangeText={setNext} />
    <TextField label="Nhập lại mật khẩu mới" secureTextEntry autoComplete="new-password" textContentType="newPassword"
      autoCapitalize="none" value={confirm} onChangeText={setConfirm} />
    <View style={styles.rules}>
      <Rule ok={lengthOk} text="Dài 12–72 byte (chữ có dấu tính 2 byte)" />
      <Rule ok={matches} text="Hai lần nhập khớp nhau" />
      {email ? <Rule ok={!hasEmail} failed={hasEmail} text="Không chứa phần tên trong email" /> : null}
    </View>
    {status ? <AppText accessibilityRole={status.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
      style={status.ok ? styles.success : styles.error}>{status.text}</AppText> : null}
    <AppButton title="Đổi mật khẩu" loading={busy} disabled={!ready} onPress={() => void submit()} />
  </PaperCard>;
}

function Rule({ ok, failed = false, text }: { ok: boolean; failed?: boolean; text: string }) {
  return <AppText variant="caption" style={failed ? styles.error : ok ? styles.success : undefined}>
    {ok ? '✓' : '•'} {text}
  </AppText>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  rules: { gap: Spacing.one },
  success: { color: Palette.ink, fontWeight: '700' },
  error: { color: Palette.danger, fontWeight: '700' },
});

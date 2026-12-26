import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Screen, TextField } from '@/components/ui';
import { useSession } from '@/providers/SessionProvider';
import { rememberResetEmail } from '@/features/auth/password-reset';
import { readDeletionNotice } from '@/features/auth/deletion-notice';
import { isGoogleSignInAvailable } from '@/features/auth/google-sign-in';
import { Spacing } from '@/constants/theme';

export default function LoginScreen() {
  const { signIn, signInGoogle } = useSession();
  const googleAvailable = isGoogleSignInAvailable();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const [deletionNotice] = useState(() => readDeletionNotice());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!email.includes('@') || !password) { setError('Nhập email và mật khẩu hợp lệ.'); return; }
    setBusy(true); setError(null);
    try {
      const profile = await signIn(email.trim(), password);
      router.replace(profile.onboardingCompletedAt ? '/journal' : '/onboarding');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể đăng nhập.'); }
    finally { setBusy(false); }
  };
  const submitGoogle = async () => {
    setBusy(true); setError(null);
    try {
      const profile = await signInGoogle();
      if (profile) router.replace(profile.onboardingCompletedAt ? '/journal' : '/onboarding');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể đăng nhập bằng Google.'); }
    finally { setBusy(false); }
  };
  return <Screen>
    <View style={styles.header}>
      <AppButton title="Quay lại" variant="secondary" onPress={() => router.back()} />
      <AppText variant="eyebrow">MYLOG · ĐĂNG NHẬP</AppText>
      <AppText variant="display">Mở sổ của bạn.</AppText>
    </View>
    <PaperCard style={styles.form}>
      {notice === 'password-reset' ? <AppText accessibilityRole="alert">
        Đã đặt lại mật khẩu. Mọi thiết bị đã được đăng xuất; hãy đăng nhập bằng mật khẩu mới.
      </AppText> : null}
      {deletionNotice ? <AppText accessibilityRole="alert">{deletionNotice}</AppText> : null}
      <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoComplete="email" placeholder="ten@example.com" />
      <TextField label="Mật khẩu" value={password} onChangeText={setPassword}
        secureTextEntry autoComplete="password" placeholder="Nhập mật khẩu" />
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
      <AppButton title="Đăng nhập" loading={busy} onPress={() => void submit()} />
      {googleAvailable ? <AppButton title="Tiếp tục với Google" variant="secondary" disabled={busy}
        accessibilityHint="Mở danh sách tài khoản Google trên thiết bị" onPress={() => void submitGoogle()} /> : null}
      <AppButton title="Quên mật khẩu?" variant="secondary" disabled={busy}
        onPress={() => { if (email.includes('@')) rememberResetEmail(email); router.push('/forgot-password'); }} />
      <AppButton title="Tạo tài khoản" variant="secondary" onPress={() => router.push('/register')} />
    </PaperCard>
  </Screen>;
}

const styles = StyleSheet.create({
  header: { gap: Spacing.three, paddingVertical: Spacing.four },
  form: { gap: Spacing.three, marginBottom: Spacing.four },
  error: { color: '#B42318' },
});

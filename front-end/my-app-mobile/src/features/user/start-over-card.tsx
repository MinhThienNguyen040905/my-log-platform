import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Sheet, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { clearUserDrafts } from '@/features/journal/drafts';
import { clearKeepsakeDrafts } from '@/features/keepsakes/use-draft';
import { successFeedback } from '@/lib/haptics';
import { resetAccountData, resetErrorMessage } from './api';
import { forgetExport } from './export-api';

const CONFIRM_PHRASE = 'BẮT ĐẦU LẠI';
const DELETED = ['Tất cả bài nhật ký, nhãn và ảnh đính kèm', 'Check-in hằng ngày và hoạt động',
  'Phân tích cảm xúc, góc nhìn, báo cáo tuần/tháng', 'Mục tiêu và thói quen tự chăm sóc', 'Thư gửi tương lai, tiến bộ nhỏ, thành tựu và câu động lực',
  'Bản xuất dữ liệu đã tạo, góp ý đã gửi', 'Bản nháp đang lưu trên máy này'];
const KEPT = ['Tài khoản, email và cách đăng nhập', 'Tên, bút danh, linh vật, ngôn ngữ, múi giờ', 'Các quyền bạn đã cho phép'];

/** "Bắt đầu hành trình mới": xóa vĩnh viễn dữ liệu nhật ký, giữ tài khoản. Xác nhận bằng ô đánh dấu, cụm từ và mật khẩu. */
export function StartOverCard({ userId, hasPassword }: { userId: string; hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = understood && phrase.normalize('NFC').trim().toUpperCase() === CONFIRM_PHRASE && (!hasPassword || password.length > 0);

  const close = () => {
    if (busy) return;
    setOpen(false); setUnderstood(false); setPhrase(''); setPassword(''); setError(null);
  };
  const submit = async () => {
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      await resetAccountData(hasPassword ? password : null);
      setPassword('');
      // Dữ liệu trên máy chỉ là bản sao tiện ích; lỗi khi dọn không làm hỏng việc xóa trên máy chủ.
      clearKeepsakeDrafts();
      await Promise.all([clearUserDrafts(userId), forgetExport(userId)]).catch(() => {});
      successFeedback();
      setBusy(false); setOpen(false);
      router.replace('/dashboard');
    } catch (cause) { setError(resetErrorMessage(cause)); setBusy(false); }
  };

  return <PaperCard style={[styles.stack, styles.danger]}>
    <AppText variant="heading">Bắt đầu hành trình mới</AppText>
    <AppText>Xóa vĩnh viễn toàn bộ dữ liệu nhật ký để bắt đầu lại từ đầu. Tài khoản vẫn giữ nguyên. Không thể hoàn tác.</AppText>
    <AppText variant="caption">Muốn giữ một bản sao? Hãy tạo bản xuất dữ liệu ở mục phía trên trước.</AppText>
    <AppButton title="Bắt đầu lại" variant="secondary" onPress={() => setOpen(true)} />
    <Sheet visible={open} title="Xóa toàn bộ dữ liệu nhật ký?" onClose={close}>
      <List title="SẼ BỊ XÓA" items={DELETED} />
      <List title="ĐƯỢC GIỮ LẠI" items={KEPT} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: understood }} disabled={busy}
        onPress={() => setUnderstood(!understood)} style={styles.check}>
        <View style={[styles.box, understood && styles.checked]} />
        <AppText style={styles.flex}>Tôi hiểu thao tác này không thể hoàn tác.</AppText>
      </Pressable>
      <TextField label={`Gõ ${CONFIRM_PHRASE} để xác nhận`} value={phrase} onChangeText={setPhrase}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" editable={!busy} />
      {hasPassword
        ? <TextField label="Mật khẩu hiện tại" secureTextEntry autoComplete="current-password" autoCapitalize="none"
            value={password} onChangeText={setPassword} editable={!busy} />
        : <AppText variant="caption">Tài khoản đăng nhập bằng Google: cần đăng nhập lại trong vòng 10 phút trước khi xóa.</AppText>}
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
      <AppButton title="Xóa vĩnh viễn và bắt đầu lại" loading={busy} disabled={!ready} onPress={() => void submit()} />
      <AppButton title="Hủy" variant="secondary" disabled={busy} onPress={close} />
    </Sheet>
  </PaperCard>;
}

function List({ title, items }: { title: string; items: string[] }) {
  return <View style={styles.list}>
    <AppText variant="eyebrow">{title}</AppText>
    {items.map((item) => <AppText key={item}>• {item}</AppText>)}
  </View>;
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

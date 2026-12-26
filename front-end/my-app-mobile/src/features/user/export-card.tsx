import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, TextField } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import { formatDay, formatTime, toLocalDate } from '@/lib/date';
import { downloadExport, exportErrorMessage, exportStage, forgetExport, getExport, lastExportId, rememberExport, requestExport,
  type DataExport } from './export-api';

const POLL_MS = 5000;
const POLL_TIMES = 24;
const STAGES = { working: 'đang chuẩn bị', ready: 'đã sẵn sàng', failed: 'chưa tạo được', expired: 'đã hết hạn' };

/** Xuất dữ liệu cá nhân (UC-22): tạo, tự hỏi trạng thái trong 2 phút, xác nhận rồi tải.
 * Tài khoản chỉ Google không có mật khẩu: tải được trong 10 phút sau khi đăng nhập. */
export function ExportCard({ userId, hasPassword }: { userId: string; hasPassword: boolean }) {
  const [item, setItem] = useState<DataExport | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useCallback(async (id: string) => {
    try { setItem(await getExport(id)); setError(null); }
    catch (cause) {
      // Bản xuất đã bị dọn ở máy chủ: quên đi để tạo bản mới.
      if (cause instanceof ApiError && cause.status === 404) { await forgetExport(userId).catch(() => {}); setItem(null); }
      throw cause;
    }
  }, [userId]);
  useFocusEffect(useCallback(() => { void lastExportId(userId).then((id) => { if (id) void check(id).catch(() => {}); }).catch(() => {}); }, [userId, check]));

  const stage = item ? exportStage(item) : null;
  const workingId = stage === 'working' ? item?.id : undefined;
  useFocusEffect(useCallback(() => {
    if (!workingId) return undefined;
    let left = POLL_TIMES;
    const timer = setInterval(() => { if (left-- <= 0) clearInterval(timer); else void check(workingId).catch(() => {}); }, POLL_MS);
    return () => clearInterval(timer);
  }, [workingId, check]));

  const act = async (step: 'create' | 'check' | 'download', operation: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await operation(); } catch (cause) { setError(exportErrorMessage(cause, step)); }
    finally { setBusy(false); }
  };
  const create = (format: 'CSV' | 'PDF') => act('create', async () => {
    const created = await requestExport(format);
    setItem(created);
    await rememberExport(userId, created.id).catch(() => {});
  });
  const expires = item?.expiresAt ? new Date(item.expiresAt) : null;

  return <PaperCard style={styles.card}>
    <AppText variant="heading" accessibilityRole="header">Xuất dữ liệu</AppText>
    <AppText>Tạo một tệp chứa dữ liệu của bạn. Tệp dùng được trong 24 giờ và không gồm ảnh trong nhật ký.</AppText>
    {item && stage ? <View style={styles.card}>
      <AppText style={styles.bold} accessibilityLiveRegion="polite">Bản {item.format} {STAGES[stage]}.</AppText>
      {stage === 'ready' && expires ? <AppText variant="caption">Tải trước {formatTime(expires)}, {formatDay(toLocalDate(expires))}.</AppText> : null}
      {stage === 'working' ? <AppButton title="Kiểm tra lại" disabled={busy} variant="secondary" onPress={() => void act('check', () => check(item.id))} /> : null}
      {stage === 'ready' ? <>
        {hasPassword
          ? <TextField label="Mật khẩu của bạn" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password}
              onChangeText={setPassword} editable={!busy} />
          : <AppText variant="caption">Tài khoản đăng nhập bằng Google: tải được trong vòng 10 phút sau khi đăng nhập.</AppText>}
        <AppButton title="Tải bản xuất" loading={busy} disabled={hasPassword && !password} onPress={() => void act('download', async () => {
          const secret = hasPassword ? password : null; setPassword(''); await downloadExport(item, secret);
        })} />
      </> : null}
    </View> : null}
    {!stage || stage === 'failed' || stage === 'expired' ? <>
      <AppButton title="Tạo bản CSV" disabled={busy} variant="secondary" onPress={() => void create('CSV')} />
      <AppButton title="Tạo bản PDF" disabled={busy} variant="secondary" onPress={() => void create('PDF')} />
    </> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger, fontWeight: '700' },
});

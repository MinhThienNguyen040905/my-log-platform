import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { confirmAction } from '@/lib/confirm';
import { getConsents, revokeConsent, type Consent } from './api';
import { consentInfo } from './consents';

/** Các quyền đã quyết định (UC-05), bằng lời dễ hiểu. Chỉ thu hồi ở đây; bật lại ở đúng tính năng cần quyền đó hoặc trên web. */
export function ConsentsCard() {
  const [consents, setConsents] = useState<Consent[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setConsents(await getConsents()); setLoadFailed(false); } catch { setLoadFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const revoke = async (consent: Consent) => {
    setBusy(true); setError(null);
    try { await revokeConsent(consent); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa thu hồi được quyền. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <PaperCard style={styles.card}>
    <AppText variant="heading" accessibilityRole="header">Quyền bạn đã cho phép</AppText>
    {!consents && !loadFailed ? <AppText variant="caption">Đang tải…</AppText> : null}
    {loadFailed ? <View style={styles.item}>
      <AppText accessibilityRole="alert">Chưa tải được các quyền.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => void load()} />
    </View> : null}
    {consents?.map((item) => {
      const info = consentInfo(item.type);
      return <View key={item.type} style={styles.item}>
        <AppText style={styles.bold}>{info.title}: {item.granted ? 'đang bật' : 'đang tắt'}</AppText>
        {info.description ? <AppText variant="caption">{info.description}</AppText> : null}
        {item.granted && info.optional ? <AppButton title="Thu hồi" accessibilityLabel={`Thu hồi quyền ${info.title}`} variant="secondary" disabled={busy}
          onPress={() => confirmAction('Thu hồi quyền?', `MyLog sẽ dừng phần “${info.title}”.`, { yes: 'Thu hồi', no: 'Giữ lại' }, () => void revoke(item))} /> : null}
      </View>;
    })}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  item: { gap: Spacing.two },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
});

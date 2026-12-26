import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen, ScreenHeader } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { FeedbackCard } from '@/features/feedback/feedback-card';
import { AccountPlanCard } from '@/features/user/account-plan-card';
import { ChangePasswordCard } from '@/features/user/change-password-card';
import { ConsentsCard } from '@/features/user/consents-card';
import { DevicesCard } from '@/features/user/devices-card';
import { ExportCard } from '@/features/user/export-card';
import { DeleteAccountCard } from '@/features/user/delete-account-card';
import { StartOverCard } from '@/features/user/start-over-card';

export default function SettingsScreen() {
  const { profile } = useProtectedProfile();
  const [passwordChanges, setPasswordChanges] = useState(0);
  const hasPassword = profile?.canChangePassword !== false;
  return <Screen><View style={styles.stack}>
    <ScreenHeader back fallback="/profile" eyebrow="TÀI KHOẢN" title="Tài khoản và dữ liệu." />
    {profile ? <>
      <AccountPlanCard plan={profile.plan} expiresAt={profile.planExpiresAt} />
      <ChangePasswordCard canChangePassword={hasPassword} email={profile.email} onChanged={() => setPasswordChanges((value) => value + 1)} />
      <DevicesCard reloadKey={passwordChanges} />
      <ConsentsCard />
      <FeedbackCard />
      <ExportCard userId={profile.userId} hasPassword={hasPassword} />
      <StartOverCard userId={profile.userId} hasPassword={hasPassword} />
      {profile.accountDeletionEnabled ? <DeleteAccountCard userId={profile.userId} hasPassword={hasPassword} /> : null}
    </> : null}
  </View></Screen>;
}
const styles = StyleSheet.create({ stack: { gap: Spacing.three, paddingBottom: Spacing.four } });

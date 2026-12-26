'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { UserProfile } from '@/types';
import { applyTheme, toTheme } from '@/lib/theme';
import { getProfile, saveAvatar, updateProfile as saveProfile, completeOnboarding as finishOnboarding, type Profile } from '../api/client';

export function useAccountProfile(profile: Profile) {
  const queryClient = useQueryClient();
  const { setLocale } = useAppLanguage();
  const profileVersion = useRef(profile.version);
  const [accountProfile, setAccountProfile] = useState(profile);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: profile.displayName || profile.penName || 'Bạn',
    penName: profile.penName || profile.displayName || 'Bạn',
    email: profile.email ?? '',
    plan: profile.plan ?? 'FREE',
    planExpiresAt: profile.planExpiresAt ?? null,
    timezone: profile.timezone,
    avatarUrl: profile.avatarUrl || '/avatar.png',
    mascot: profile.mascot ?? 'sprout',
    theme: toTheme(profile.theme),
    language: profile.locale === 'en' ? 'en' : 'vi',
    isOnboarded: profile.onboardingCompletedAt !== null,
    journalingGoals: profile.onboardingGoals,
    isAdmin: profile.isAdmin === true,
    canChangePassword: profile.canChangePassword ?? true,
    accountDeletionEnabled: profile.accountDeletionEnabled === true,
  });

  // Covers a new device, another account on this one, and a change made elsewhere.
  useEffect(() => { applyTheme(toTheme(userProfile.theme)); }, [userProfile.theme]);

  const updateProfile = async (data: Partial<UserProfile>) => {
    const saved = await saveProfile({
      ...(data.name !== undefined ? { displayName: data.name } : {}),
      ...(data.penName !== undefined ? { penName: data.penName } : {}),
      ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
      ...(data.language !== undefined ? { locale: data.language } : {}),
      ...(data.mascot !== undefined ? { mascot: data.mascot } : {}),
      ...(data.theme !== undefined ? { theme: data.theme } : {}),
      ...(data.journalingGoals !== undefined ? { onboardingGoals: data.journalingGoals.map((goal) => goal.toUpperCase()) } : {}),
    }, profileVersion.current);
    profileVersion.current = saved.version;
    setAccountProfile(saved);
    queryClient.setQueryData(['auth', 'session'], saved);
    if (saved.locale === 'vi' || saved.locale === 'en') await setLocale(saved.locale);
    setUserProfile((previous) => ({
      ...previous,
      name: saved.displayName || 'Bạn',
      penName: saved.penName || 'Bạn',
      timezone: saved.timezone,
      language: saved.locale === 'en' ? 'en' : 'vi',
      journalingGoals: saved.onboardingGoals,
      mascot: saved.mascot ?? previous.mascot,
      theme: saved.theme ?? previous.theme,
      isAdmin: saved.isAdmin ?? previous.isAdmin,
      avatarUrl: saved.avatarUrl || '/avatar.png',
    }));
    void queryClient.invalidateQueries({ queryKey: ['dashboard', profile.userId] });
    void queryClient.invalidateQueries({ queryKey: ['reports', profile.userId] });
    void queryClient.invalidateQueries({ queryKey: ['insights', profile.userId] });
    return saved;
  };

  const reloadProfile = useCallback(async () => {
    const fresh = await getProfile();
    profileVersion.current = fresh.version;
    setAccountProfile(fresh);
    queryClient.setQueryData(['auth', 'session'], fresh);
    if (fresh.locale === 'vi' || fresh.locale === 'en') await setLocale(fresh.locale);
    setUserProfile((previous) => ({
      ...previous,
      name: fresh.displayName || fresh.penName || 'Bạn',
      penName: fresh.penName || fresh.displayName || 'Bạn',
      timezone: fresh.timezone,
      language: fresh.locale === 'en' ? 'en' : 'vi',
      journalingGoals: fresh.onboardingGoals,
      mascot: fresh.mascot ?? previous.mascot,
      theme: fresh.theme ?? previous.theme,
      email: fresh.email ?? previous.email,
      plan: fresh.plan ?? 'FREE',
      planExpiresAt: fresh.planExpiresAt ?? null,
      isOnboarded: fresh.onboardingCompletedAt !== null,
      isAdmin: fresh.isAdmin ?? previous.isAdmin,
      canChangePassword: fresh.canChangePassword ?? previous.canChangePassword ?? true,
      accountDeletionEnabled: fresh.accountDeletionEnabled === true,
      avatarUrl: fresh.avatarUrl || '/avatar.png',
    }));
    return fresh;
  }, [queryClient, setLocale]);

  const completeOnboarding = async () => {
    const saved = await finishOnboarding(profileVersion.current);
    profileVersion.current = saved.version;
    setAccountProfile(saved);
    setUserProfile((previous) => ({ ...previous, isOnboarded: saved.onboardingCompletedAt !== null }));
    return saved;
  };

  const updateAvatar = async (file: File | null) => {
    const saved = await saveAvatar(file, profileVersion.current);
    profileVersion.current = saved.version;
    setAccountProfile(saved);
    queryClient.setQueryData(['auth', 'session'], saved);
    setUserProfile((previous) => ({ ...previous, avatarUrl: saved.avatarUrl || '/avatar.png' }));
    return saved;
  };

  return { userProfile, accountProfile, reloadProfile, updateProfile, updateAvatar, completeOnboarding };
}

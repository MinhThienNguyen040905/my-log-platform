import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/providers/ToastProvider';
import { fetchSafetyResources } from '../api/safety-api';
import { fetchSafetyPolicies, fetchSafetyStatus } from '../api/safety-policy-api';

const safetyKey = (userId: string) => ['admin', userId, 'safety'];

/** Every support resource; a short list, so the pages filter it themselves (UC-28). */
export function useSafetyResources(userId: string, enabled: boolean) {
  return useQuery({ queryKey: [...safetyKey(userId), 'resources'], queryFn: fetchSafetyResources, enabled });
}
export function useSafetyPolicies(userId: string, enabled: boolean) {
  return useQuery({ queryKey: [...safetyKey(userId), 'policies'], queryFn: fetchSafetyPolicies, enabled });
}
export function useSafetyStatus(userId: string, enabled: boolean) {
  return useQuery({ queryKey: [...safetyKey(userId), 'status'], queryFn: fetchSafetyStatus, enabled });
}

export type RunSafetyAction<T> = (action: () => Promise<T>, message: string) => Promise<void>;

/** One change to a resource or a policy; `onSaved` runs after the page shows the new state. */
export function useSafetyAction<T>(userId: string, onSaved: (saved: T) => void) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Everything is loaded again, because approving one item also retires the one it replaces.
  const reload = () => client.invalidateQueries({ queryKey: safetyKey(userId) });

  const run: RunSafetyAction<T> = async (action, message) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await action();
      await reload();
      showToast({ title: message, type: 'success' });
      onSaved(saved);
    } catch (failure) {
      setError(failure);
      // Refused because something changed elsewhere: show what it is now.
      void reload();
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, reload };
}

import { useQuery } from '@tanstack/react-query';
import { fetchSafetyResources } from '../api/safety-api';

/** Every support resource; a short list, so the pages filter it themselves (UC-28). */
export function useSafetyResources(userId: string, enabled: boolean) {
  return useQuery({ queryKey: ['admin', userId, 'safety-resources'], queryFn: fetchSafetyResources, enabled });
}

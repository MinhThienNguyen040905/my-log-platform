import { apiJson, apiJsonBody } from '@/lib/api/client';

export interface SafetyResourceInput {
  resourceType: string;
  name: string;
  contactValue: string | null;
  description: string | null;
  sourceUrl: string;
}
export interface AdminSafetyResource extends SafetyResourceInput {
  id: string;
  locale: string;
  countryCode: string;
  status: string;
  version: number;
  /** The approved resource this draft takes over from once approved. */
  replacesId: string | null;
  verifiedAt: string | null;
  verifyDueAt: string | null;
  /** Users see it now. */
  visible: boolean;
  createdAt: string;
  updatedAt: string;
}

const PATH = 'admin/safety/resources';
const act = (id: string, action: string, body: unknown): Promise<AdminSafetyResource> =>
  apiJson(`${PATH}/${id}:${action}`, { method: 'POST', ...apiJsonBody(body) });

export async function fetchSafetyResources(): Promise<AdminSafetyResource[]> {
  return (await apiJson<{ items: AdminSafetyResource[] }>(PATH)).items;
}
export function createSafetyResource(input: SafetyResourceInput, replacesId: string | null): Promise<AdminSafetyResource> {
  return apiJson(PATH, { method: 'POST', ...apiJsonBody({ ...input, replacesId }) });
}
export function updateSafetyResource(id: string, input: SafetyResourceInput): Promise<AdminSafetyResource> {
  return apiJson(`${PATH}/${id}`, { method: 'PATCH', ...apiJsonBody(input) });
}
/** The backend refuses both without the admin's confirmation of having compared the official page (UC-28). */
export const approveSafetyResource = (id: string, reviewConfirmed: boolean) => act(id, 'approve', { reviewConfirmed });
export const verifySafetyResource = (id: string, reviewConfirmed: boolean) => act(id, 'verify', { reviewConfirmed });
export const retireSafetyResource = (id: string, reasonCode: string) => act(id, 'retire', { reasonCode });

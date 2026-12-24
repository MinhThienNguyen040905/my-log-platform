import { apiJson, apiJsonBody } from '@/lib/api/client';

export interface SafetyPolicy {
  id: string;
  version: string;
  status: string;
  /** Rules and classifier that ran when the draft was made; null only in rows not written by this page. */
  ruleVersion: string | null;
  classifierProvider: string | null;
  classifierVersion: string | null;
  minConfidence: number | null;
  evaluationRef: string | null;
  approvedAt: string | null;
  retiredAt: string | null;
  createdAt: string;
}
export interface SafetyStatus {
  ruleVersion: string;
  activePolicy: SafetyPolicy | null;
  policyState: 'NONE' | 'ACTIVE' | 'RULE_MISMATCH' | 'APPROVER_MISSING';
  /** Entries held back until they can be screened again. */
  waitingEntries: number;
  visibleResources: number;
  dueResources: number;
}
export interface ClassifierCheck {
  state: 'READY' | 'NOT_CONFIGURED' | 'UNAVAILABLE' | 'NOT_ALLOWED';
  provider: string | null;
  version: string | null;
}

const PATH = 'admin/safety/policies';
const act = (id: string, action: string, body: unknown): Promise<SafetyPolicy> =>
  apiJson(`${PATH}/${id}:${action}`, { method: 'POST', ...apiJsonBody(body) });

export const fetchSafetyStatus = (): Promise<SafetyStatus> => apiJson('admin/safety/status');
export async function fetchSafetyPolicies(): Promise<SafetyPolicy[]> {
  return (await apiJson<{ items: SafetyPolicy[] }>(PATH)).items;
}
/** Sends one fixed sentence to the running classifier; at most ten times an hour. */
export const checkSafetyClassifier = (): Promise<ClassifierCheck> => apiJson('admin/safety/classifier:check', { method: 'POST' });
export const createSafetyPolicy = (minConfidence: number, evaluationRef: string): Promise<SafetyPolicy> =>
  apiJson(PATH, { method: 'POST', ...apiJsonBody({ minConfidence, evaluationRef }) });
export const approveSafetyPolicy = (id: string, reviewConfirmed: boolean) => act(id, 'approve', { reviewConfirmed });
export const retireSafetyPolicy = (id: string, reasonCode: string) => act(id, 'retire', { reasonCode });

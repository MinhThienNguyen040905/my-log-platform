import { apiJson, apiJsonBody } from '@/lib/api/client';

export type KnowledgeVersion = {
  itemId: string; versionId: string; version: number; slug: string;
  topicCode: string; locale: string; title: string; content: string;
  status: string; checksum: string; chunkStrategyVersion: string;
  effectiveFrom: string | null; effectiveTo: string | null;
  sourceName: string; sourceUrl: string | null;
};
/** `version`, `title`, `status` and `updatedAt` describe the newest version that matches the status filter. */
export type KnowledgeItemSummary = {
  itemId: string; slug: string; topicCode: string; locale: string; title: string;
  version: number; status: string; latestVersion: number; approvedVersion: number | null; updatedAt: string;
};
export type KnowledgeItemPage = { items: KnowledgeItemSummary[]; nextCursor: string | null };
export type KnowledgeVersionSummary = {
  version: number; title: string; status: string; reasonCode: string | null; updatedAt: string;
};
export type CreateKnowledgeItem = {
  slug: string; topicCode: string; locale: string; sourceName: string;
  sourceUrl?: string | null; ownerTeam: string; title: string; content: string;
  effectiveFrom?: string | null; effectiveTo?: string | null;
};
export type WriteKnowledgeVersion = {
  title: string; content: string; effectiveFrom?: string | null; effectiveTo?: string | null;
};

const itemPath = (itemId: string) => `admin/knowledge-items/${encodeURIComponent(itemId)}`;
const versionPath = (itemId: string, version: number) => `${itemPath(itemId)}/versions/${version}`;

export function listKnowledgeItems(filter: { status?: string; topicCode?: string }, cursor?: string): Promise<KnowledgeItemPage> {
  const query = new URLSearchParams({ limit: '20' });
  if (filter.status) query.set('status', filter.status);
  if (filter.topicCode) query.set('topicCode', filter.topicCode);
  if (cursor) query.set('cursor', cursor);
  return apiJson(`admin/knowledge-items?${query}`);
}
export function listKnowledgeVersions(itemId: string): Promise<{ items: KnowledgeVersionSummary[] }> {
  return apiJson(`${itemPath(itemId)}/versions`);
}
export function createKnowledgeItem(input: CreateKnowledgeItem): Promise<KnowledgeVersion> {
  return apiJson('admin/knowledge-items', { method: 'POST', ...apiJsonBody(input) });
}
export function getKnowledgeVersion(itemId: string, version: number): Promise<KnowledgeVersion> {
  return apiJson(versionPath(itemId, version));
}
export function createKnowledgeVersion(itemId: string, input: WriteKnowledgeVersion): Promise<KnowledgeVersion> {
  return apiJson(`${itemPath(itemId)}/versions`, { method: 'POST', ...apiJsonBody(input) });
}
export function updateKnowledgeDraft(itemId: string, version: number, input: WriteKnowledgeVersion): Promise<KnowledgeVersion> {
  return apiJson(versionPath(itemId, version), { method: 'PATCH', ...apiJsonBody(input) });
}
export function submitKnowledgeVersion(itemId: string, version: number): Promise<KnowledgeVersion> {
  return apiJson(`${versionPath(itemId, version)}:submit`, { method: 'POST' });
}
/** The backend refuses an approval without the admin's confirmation of the check (UC-27). */
export function approveKnowledgeVersion(itemId: string, version: number, reviewConfirmed: boolean): Promise<KnowledgeVersion> {
  return apiJson(`${versionPath(itemId, version)}:approve`, { method: 'POST', ...apiJsonBody({ reviewConfirmed }) });
}
export function rejectKnowledgeVersion(itemId: string, version: number, reasonCode: string): Promise<KnowledgeVersion> {
  return apiJson(`${versionPath(itemId, version)}:reject`, { method: 'POST', ...apiJsonBody({ reasonCode }) });
}
export function archiveKnowledgeVersion(itemId: string, version: number, reasonCode: string): Promise<KnowledgeVersion> {
  return apiJson(`${versionPath(itemId, version)}:archive`, { method: 'POST', ...apiJsonBody({ reasonCode }) });
}

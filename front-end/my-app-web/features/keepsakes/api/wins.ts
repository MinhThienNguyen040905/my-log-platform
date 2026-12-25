import { apiJson, apiJsonBody, apiQuery, apiResponse } from '@/lib/api/client';

/** `journalEntryId` is null without a link and after the linked entry is deleted. `JOURNAL`: a sentence AI found in that entry, not edited yet. */
export type Win = { id: string; text: string; occurredOn: string; journalEntryId: string | null; version: number; source: 'USER' | 'JOURNAL' };
export type WinPage = { items: Win[]; nextCursor: string | null };
export type WinInput = { text: string; occurredOn: string; journalEntryId: string | null };

const winPath = (id: string) => `keepsakes/wins/${encodeURIComponent(id)}`;

export function listWins(cursor: string | null, limit: number): Promise<WinPage> {
  return apiJson(`keepsakes/wins${apiQuery({ cursor: cursor ?? undefined, limit })}`);
}
export function createWin(input: WinInput): Promise<Win> {
  return apiJson('keepsakes/wins', { method: 'POST', ...apiJsonBody(input) });
}
export function updateWin(win: Win, input: WinInput): Promise<Win> {
  const { journalEntryId, ...rest } = input;
  // An unchanged link is left out: its entry may have been deleted since the page was loaded.
  const link = journalEntryId === win.journalEntryId ? {} : journalEntryId ? { journalEntryId } : { unlinkEntry: true };
  return apiJson(winPath(win.id), { method: 'PATCH', ...apiJsonBody({ ...rest, ...link }, { 'If-Match': `"${win.version}"` }) });
}
export async function deleteWin(id: string): Promise<void> { await apiResponse(winPath(id), { method: 'DELETE' }); }

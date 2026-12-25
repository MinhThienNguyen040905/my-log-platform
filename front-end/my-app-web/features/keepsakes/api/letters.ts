import { apiJson, apiJsonBody, apiResponse } from '@/lib/api/client';

/** SEALED = not due yet, READY = can be opened now, OPENED = opened at least once. */
export type LetterState = 'SEALED' | 'READY' | 'OPENED';
/** What the envelope shows. The text only comes back from openLetter/updateLetter. */
export type LetterSummary = {
  id: string; title: string | null; openOn: string | null; state: LetterState; showDueCard: boolean;
  createdAt: string; openedAt: string | null; version: number;
};
export type LetterResult = { letter: LetterSummary; body: string | null; showSupport: boolean };
export type CreateLetter = { title?: string; body: string; openOn: string | null };
/** Omitted fields stay as they are; `anytime` removes the date. */
export type UpdateLetter = { title?: string; body?: string; openOn?: string; anytime?: boolean };

const letterPath = (id: string) => `keepsakes/letters/${encodeURIComponent(id)}`;

export async function listLetters(): Promise<LetterSummary[]> {
  return (await apiJson<{ items: LetterSummary[] }>('keepsakes/letters')).items;
}
export function createLetter(input: CreateLetter): Promise<LetterResult> {
  return apiJson('keepsakes/letters', { method: 'POST', ...apiJsonBody(input) });
}
export function openLetter(id: string, early: boolean): Promise<LetterResult> {
  return apiJson(`${letterPath(id)}:open`, { method: 'POST', ...apiJsonBody({ early }) });
}
export function updateLetter(id: string, version: number, input: UpdateLetter): Promise<LetterResult> {
  return apiJson(letterPath(id), { method: 'PATCH', ...apiJsonBody(input, { 'If-Match': `"${version}"` }) });
}
export async function deleteLetter(id: string): Promise<void> { await apiResponse(letterPath(id), { method: 'DELETE' }); }
export async function dismissLetterCard(id: string): Promise<void> {
  await apiResponse(`${letterPath(id)}:dismiss-card`, { method: 'POST', ...apiJsonBody({}) });
}

export type KeepsakePreferences = { letterDueCard: boolean; journalWinsAvailable: boolean };
export function getKeepsakePreferences(): Promise<KeepsakePreferences> { return apiJson('keepsakes/preferences'); }
export function saveKeepsakePreferences(input: Pick<KeepsakePreferences, 'letterDueCard'>): Promise<KeepsakePreferences> {
  return apiJson('keepsakes/preferences', { method: 'PUT', ...apiJsonBody(input) });
}

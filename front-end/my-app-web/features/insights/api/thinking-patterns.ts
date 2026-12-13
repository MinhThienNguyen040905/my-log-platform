import { apiJson, apiJsonBody, apiResponse } from '@/lib/api/client';

/** Consent that switches "Điều mình nhận ra" on; off until the user opts in. */
export const THINKING_PATTERNS_CONSENT = 'THINKING_PATTERNS';
/** Consent document of the reflection journey (spec/15 §7.3): topics, emotions and thinking habits. */
export const JOURNEY_CONSENT_VERSION = 'jr-v1';

export type PatternFeedback = 'CONFIRMED' | 'NOT_REALLY';
export type NotReallyReason = 'NOT_LIKE_ME' | 'DONT_WANT_TO_SEE' | 'WRONG_QUOTE';
export type PatternCardType = 'THINKING' | 'EMOTION_LINK' | 'FADED';
/** NONE: off; THINKING_ONLY: agreed to the old text (thinking habits only); JOURNEY: agreed to jr-v1. */
export type ConsentScope = 'NONE' | 'THINKING_ONLY' | 'JOURNEY';
export type ProgressVerdict = 'TOT_LEN' | 'CHUA_DOI' | 'CHUA_DU';

export type PatternProgress = {
  verdict: ProgressVerdict;
  before: { hits: number; total: number };
  after: { hits: number; total: number };
  final: boolean;
  checkedOn: string;
  message: string;
};

/**
 * A card of "Điều mình nhận ra" (spec/06, spec/15): a thinking habit, a topic that tends to come with heavy or light
 * writing, or a good thing that went quiet. Never a diagnosis; texts are built by the server from reviewed templates.
 */
export type ThinkingPattern = {
  id: string; type: PatternCardType; direction: 'NEG' | 'POS' | null; topicLabel: string | null;
  code: string | null; name: string; narrative: string; explanation: string | null;
  steps: string[]; quotes: { text: string; date: string }[];
  entryCount: number; weekCount: number; from: string; to: string;
  stats: { hits: number | null; total: number; baseRate: number | null; silenceDays: number | null } | null;
  progress: PatternProgress | null;
  feedback: PatternFeedback | null; planGoalId: string | null; planStartedAt: string | null;
  generatedBy: 'TEMPLATE' | 'AI_ASSISTED';
  /** False while the explanation and steps are draft texts awaiting professional review. */
  contentReviewed: boolean;
};

export type PatternList = { items: ThinkingPattern[]; consentScope: ConsentScope };

export function listThinkingPatterns(): Promise<PatternList> {
  return apiJson<PatternList>('patterns?scope=journey');
}

/** Recomputes the cards from already-read entries (rate limited, no AI call). */
export function refreshThinkingPatterns(): Promise<PatternList> {
  return apiJson<PatternList>('patterns:refresh?scope=journey', { method: 'POST' });
}

export async function sendPatternFeedback(id: string, feedback: PatternFeedback, reason?: NotReallyReason): Promise<void> {
  await apiResponse(`patterns/${encodeURIComponent(id)}`, {
    method: 'PATCH', ...apiJsonBody(reason ? { feedback, reason } : { feedback }),
  });
}

export async function hideThinkingPattern(id: string): Promise<void> {
  await apiResponse(`patterns/${encodeURIComponent(id)}`, { method: 'PATCH', ...apiJsonBody({ status: 'HIDDEN' }) });
}

/** Creates the three-week self-care goal; safe to call again (returns the same goal). */
export function startPatternPlan(id: string): Promise<{ goalId: string; created: boolean }> {
  return apiJson(`patterns/${encodeURIComponent(id)}:start-plan`, { method: 'POST' });
}

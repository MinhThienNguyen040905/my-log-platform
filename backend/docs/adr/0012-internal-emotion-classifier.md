# ADR-0012: Internal emotion classifier for journal analysis

- Status: Accepted
- Date: 2026-12-14
- Owners: backend team; model approval requires the project owner (see open items)
- Related: ADR-0004, ADR-0009, `spec/05-ai-analysis.md`, `docs/AI_CLASSIFIER_FINETUNE_PLAN.md`

## Context

Journal analysis asks one external LLM provider (ADR-0009) for sentiment, emotions, topics and a
reflection. Emotion codes from the LLM are inconsistent between runs and providers, and the
`pattern-lab` experiment (2026-12-09) showed that classifier scores improved downstream cards.
A multi-label XLM-R base classifier was fine-tuned on synthetic diary text only (6,585 sentences,
8 labels: the 7 spec-05 codes plus `NEUTRAL`) and exported to ONNX int8 (364 MB, ~15 ms per
sentence on 4 CPU threads, ~580 MB RAM).

## Decision

- When `mylog.analysis.emotion-classifier.url` is set, the analysis worker obtains emotions only
  from an internal, authenticated HTTP service (`emotion-model/serve.py`) through the
  `EmotionClassifier` port. Provider emotions are ignored. When the URL is empty, behavior is
  unchanged.
- The service is called after the same account, `AI_PROCESSING` consent and safety checks as
  the provider, outside any database transaction, and before the provider call.
- Failure, timeout or a response that breaks the contract is a transient job failure. There is
  no fallback to provider emotions, so one result never mixes two emotion sources.
- `NEUTRAL` means "no prominent emotion": it is never stored or returned. The public API and
  emotion codes are unchanged, so clients need no change.
- Long entries are split into consecutive chunks of at most 128 tokens (at most 64 chunks); a
  label is kept if it passes its threshold in any chunk, scored by its maximum probability, and
  at most 5 labels are kept by score.
- Each analysis records `emotion_model_version` (V26).
- The service follows the safety-model pattern: bearer token, no request or access logging,
  TLS upstream, artifact mounted read-only with a SHA-256 check, and refusal to load a model
  whose metadata is not `approved: true` except under an explicit local-only flag.
- The safety classifier stays a separate process even if it later reuses the same serving code:
  safety is a synchronous, fail-closed gate, while emotions are asynchronous and change more
  often. A restart or crash of one must not affect the other.

## Consequences

- Emotion results no longer depend on the external provider or its prompt, and no journal text
  is sent anywhere new: the service runs inside mylog infrastructure.
- One more service to deploy and monitor (~600 MB RAM). Its outage delays analysis through the
  existing retry and backoff, and can end in `ANALYSIS_FAILED` after 5 attempts.
- The prompt still asks the provider for emotions (wasted tokens) until a later prompt version
  removes them.
- The current model passed thresholds that were lowered after seeing holdout results
  (macro-F1 0.745). The project owner later selected the reviewed 400-example holdout
  for this artifact and approved `xlmr-v2-int8` on 2026-12-15 under revised criteria.
  The owner had seen those scores before revising the criteria. The ONNX hash and
  approval record are documented in `AI_CLASSIFIER_FINETUNE_PLAN.md` section 7.

## Rollback

Clear `MYLOG_EMOTION_CLASSIFIER_URL` and restart the worker: emotions come from the provider
again. Results already stored keep their `emotion_model_version`.

## Open items

- Deploy and verify the approved artifact on staging before enabling it on the live worker.
- Removing emotions from the provider prompt (`journal-structured-v3`).

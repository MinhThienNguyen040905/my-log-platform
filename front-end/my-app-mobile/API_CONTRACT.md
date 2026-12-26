# Mobile API inventory — source reconciliation 2026-12-06

Reconciled with backend controllers and mobile API modules on 2026-12-06; no API calls or tests were rerun for this documentation update. Feature behavior is governed by [spec](../../spec/mucluc.md); this inventory describes calls present in source. Native mobile calls `${EXPO_PUBLIC_API_BASE_URL}/api/v1` directly; Next.js `/api/*` routes are web-only. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for earlier smoke/Expo web results and Android emulator checks through 2026-12-03; full physical-device/iOS verification remains open.

## Auth — `/api/v1/auth`

| Operation | Request | Success | Notes |
| --- | --- | --- | --- |
| `POST /register` | `email`, `password` (12–128 characters), IANA `timezone`, `locale`, `termsVersion`, `privacyVersion`, `acceptTerms=true`, `acceptPrivacy=true` | `202` `{registrationId, ...}` | Pending registration only; no session. |
| `POST /email-verifications` | `{email}` | `202` | Resend. |
| `POST /email-verifications:confirm-code` | `{email, code}` where code has 8 digits | `204` | Verify by code. |
| `POST /email-verifications:confirm` | `{token}` | `204` | Verify by link, user confirmation required. |
| `POST /login` | `{email, password, deviceName?}` | `200` `{userId, accessToken, refreshToken, expiresInSeconds}` | Tokens are returned in JSON for native storage. |
| `POST /google` | `{idToken, timezone, locale, deviceName}` from native Google Sign-In using the backend web client ID | `200` same token shape | Backend also accepts web `code` (exactly one of code/idToken). Mobile requires a development/release build with native module and configured client ID; hidden on Expo Go/web. Android sign-in recorded in UC-02; iOS still open. |
| `POST /refresh` | `{refreshToken}` | `200` same token shape | Refresh token rotates; replace stored token atomically. |
| `POST /logout` | Bearer access token | `204` | Clear local credentials even when network logout cannot complete. |
| `POST /password-resets` | `{email}` | `202` | Same generic message whether or not the email exists. Added 2026-11-11. |
| `POST /password-resets:confirm-code` | `{email, code, newPassword}`; code has 8 digits, password 12–72 UTF-8 bytes | `204` | `401` invalid/expired code; `400` with `detail` `NEW_PASSWORD_SAME_AS_OLD`, `PASSWORD_CONTAINS_USER_INFO` or `PASSWORD_LENGTH_INVALID`; `429` rate limited. Success revokes every session, so mobile clears its stored token. The email link (`#token=`) opens the web page until Universal/App Links exist. |

## Account — `/api/v1/me` (Bearer)

| Operation | Request | Success | Notes |
| --- | --- | --- | --- |
| `GET /me` | — | `200` profile and `ETag` | Includes userId, names/goals, timezone/locale, mascot, theme, onboardingCompletedAt, version, email, canChangePassword, isAdmin/adminPermissions, plan/planExpiresAt. Admin fields are for the web console. `plan` is the plan in force (`FREE`/`PRO`, admin-granted, label only, spec UC-30); `planExpiresAt` is set only while Pro has an end date. Shown on the account settings screen. |
| `PATCH /me` | Profile fields plus `If-Match` version | `200` updated profile/ETag | Handle version conflict without silent overwrite. |
| `POST /me/onboarding:complete` | `If-Match` version | `200` updated profile/ETag | No JSON body. |
| `GET /me/consents` | — | `200` consent array | Each item has type, document version, granted state and time. |
| `PUT /me/consents/{type}` | `{documentVersion, granted}` | `204` | Optional consent UI must follow published documents. |
| `GET /me/sessions` | — | `200` session array | Account management slice. |
| `DELETE /me/sessions/{sessionId}` | — | `204` | Account management slice. |
| `DELETE /me/sessions?exceptCurrent=true` | — | `204` | Required query flag. |
| `POST /me/password` | `{currentPassword, newPassword}` | `204` | Keeps current session, revokes others; mobile UI/API exist, earlier checks are static/bundle only. See UC-03 for validation/errors. |
| `POST /me/data:reset` | `{password?, confirm: true}` | `204` | Password or Google session created within 10 minutes; mobile confirmation UI clears user drafts after success. API from the new UI remains unverified; required durable asset cleanup/profile reset are still missing in backend (UC-29). |
| `PUT /me/avatar` | `If-Match`, multipart `file` JPEG/PNG ≤ 5 MB | `200` profile + ETag | Server crops/resizes to 256×256 JPEG and encrypts it in the profile payload. `avatarUrl` is an owner-only data URL (null for no avatar). Mobile has picker, preview/save/cancel; updates session after success. |
| `DELETE /me/avatar` | `If-Match` | `200` profile (`avatarUrl=null`) + ETag | Shared quota 10 attempts/hour/user. Stale version → 409, invalid image → 400, quota → 429. No new DB migration. |

## Journal — `/api/v1` (Bearer)

| Operation | Request | Success | Notes |
| --- | --- | --- | --- |
| `GET /journal-entries` | Optional `from`, `to`, `tag`, `favorite`, `cursor`, `limit` | `200` `{items, nextCursor}` | `limit` 1–100 per backend README. |
| `GET /journal-entries/{id}` | — | `200` detail and `ETag` | Detail contains `contentJson`, `rowVersion`, status and safety fields. |
| `POST /journal-entries` | `Idempotency-Key`; `contentJson`, `timezone`, optional title, time, mood and metrics | `201` detail and `ETag` | JSON must match backend allowlist. |
| `PATCH /journal-entries/{id}` | `If-Match` plus changed fields | `200` detail and `ETag` | Sends `tagIds` with the content. On `409` the client compares `contentVersion`, then lets the user choose which version to keep. |
| `DELETE /journal-entries/{id}` | `If-Match` | `204` | Version required. |
| `PUT/DELETE /journal-entries/{id}/favorite` | — | `200` detail and `ETag` | Toggle favorite. |
| `GET/POST /journal-tags` | POST `{name, color?}` | `200` list / `201` tag | Tag metadata. |
| `PUT/DELETE /journal-entries/{id}/tags/{tagId}` | — | `204` | Attach/detach. |
| `GET /journal-entries/{id}/analysis` | — | `200` `{entryId, contentVersion, status, analysisId, sentiment, sentimentScore, emotions, topics, reflection}` | `status` is `journal_entries.analysis_status`: `NOT_REQUESTED`, `PENDING`, `ANALYZING`, `ANALYZED`, `ANALYSIS_FAILED`, `ANALYSIS_OUTDATED`, `BLOCKED_BY_SAFETY`. Content fields are set only when `ANALYZED`. Mobile polls with backoff (2→4→8→16→30 s, about 2 minutes) and never shows score, IDs or raw status. Added 2026-11-11. |
| `POST /journal-entries/{id}/analysis:retry` | — | `200` `{status}` | `409` without `AI_PROCESSING` consent or when safety does not permit analysis; `429` when retried too soon. |
| `GET /safety/resources?locale=vi-VN&country=VN` | Public, no token | `200` array of approved resources | Only approved, verified resources with an HTTPS source. Mobile opens the safety screen when a saved entry has `riskLevel` `HIGH`/`CRITICAL`; no phone number is hard-coded in the app. Added 2026-11-11. |

Backend journal create/update DTOs accept `title`, `contentJson`, `location`, `occurredAt`, `timezone`, `moodCode`, `moodScore`, `stressScore`, `energyScore`, and `sleepMinutes`; create requires `contentJson` and `timezone`. Native editor uses tentap rich text plus `prepareContent`; Expo web editor is plain text. Entries with `promptQuestion` are read-only on mobile. Web editor/storage/proxy code are not shared with native. Mobile tag picker already reads `GET /journal-entries/{id}/tags`; this is implemented, not a planned backend addition.

Additional journal calls present in source: `/journal-entries/search`, `/journal-entries/daily-counts`, multipart `POST /journal-assets/upload`, batch `POST /journal-assets/urls`, `GET /journal-assets/{id}/url`, `POST /journal-writing-suggestions` and `GET /companion/title-suggestions`. Bodies/statuses and safety gates follow [journal spec](../../spec/03-journal/README.md) and [companion spec](../../spec/10-companion.md). Title suggestions are static catalog content, not AI output.

## Overview, self-care and data export — `/api/v1` (Bearer)

| Operation | Request | Success | Mobile use |
| --- | --- | --- | --- |
| `GET /dashboard` | `range=7d\|30d\|90d` | `200` totals and daily timeline | Dashboard shows only returned metrics. |
| `GET /insights`, `GET /reports` | `cursor`, `limit` | `200` `{items,nextCursor}` | Empty state when backend has no result. |
| `GET /reports/{id}` | — | `200` report detail | Detail screen. |
| `GET /reports/availability` | — | `200 {enabled}` | Authenticated configuration availability, not worker health. Overview checks before creating/polling. Saved snapshots remain readable when disabled. |

2026-12-16: `POST /reports` and `POST /reports/{id}:regenerate` return `503 REPORTS_UNAVAILABLE` without enqueue/quota consumption when report processing is disabled. Overview owns the weekly shelf, monthly reports open at `/monthly`, and a report opens at `/report/[id]`; the insight tab keeps thinking patterns and self-care.
| `GET/POST /self-care/goals` | POST `{category,title}` | `200` list / `201` goal | Category is one of `SLEEP`, `MINDFULNESS`, `EXERCISE`, `SOCIAL`, `CUSTOM`. |
| `POST /self-care/goals/{id}/habits` | `{title,targetValue,unit,frequencyType,daysOfWeek?,toolCode?}` | `201` habit | UI supports DAILY/WEEKLY; send `daysOfWeek` only for WEEKLY (DAILY with days is `400`); goal/habit PATCH sends If-Match, DELETE calls also exist. |
| `PUT/DELETE /self-care/habits/{id}/completions/{localDate}` | PUT `{value}` | `200`/`204` | Uses the habit's timezone for the local date; days before `createdOn` are `400`. |
| `POST /exports`, `GET /exports/{id}` | POST `{format: CSV\|PDF}` | `202`/`200` export status | Last export ID is kept per user. |
| `POST /exports/{id}:authorize-download` | `{password?}` | `200` short-lived signed relative URL | Password accounts confirm the password: wrong → `403 PASSWORD_INCORRECT`, 5 failures in 15 minutes → `429`. Google-only accounts omit it and need a session created within 10 minutes, otherwise `403 RECENT_LOGIN_REQUIRED`. |
| `GET /exports/{id}/file` | Signed `expires`, `signature` plus bearer token | `200` file | File is shared from temporary cache on native and removed after sharing. |

Account deletion ([UC-23](../../spec/12-export-deletion/UC-23-delete-account.md)): `POST /account-deletion-requests` with `{password?}` returns `202` with `scheduledFor`, closes the account and revokes every session. Refusals: `403 PASSWORD_INCORRECT` or `RECENT_LOGIN_REQUIRED`, `409 LAST_ADMIN`, `429`. Signing in before `scheduledFor` cancels it and the sign-in response has `deletionCancelled: true`. The card is shown only when `GET /me` returns `accountDeletionEnabled: true`.

Keepsakes (`/keepsakes/letters`, `/wins`, `/achievements:refresh`, `/motivation`, `/preferences`) follow [spec 16](../../spec/16-keepsakes/README.md) section 4; updates send `If-Match`, and `achievements:refresh` runs only when the user opens that box because each new code is announced once.

Further implemented calls: check-in GET/PUT/list under `/check-ins`; insight refresh/hide and `/insights/mascot`; report create/regenerate/allowance; patterns list/refresh/feedback/hide/start-plan under `/patterns`; feedback POST `/feedback`. See specs 04, 06, UC-15, UC-21 for contracts. The thinking-pattern UI lists and refreshes with `?scope=journey` (spec 15: card `type`, `topicLabel`, `stats`, `progress`; list `consentScope`) and grants `THINKING_PATTERNS` with document version `jr-v1` (revoke keeps the stored version); new password/feedback/start-over screens have no recorded live-API verification yet. CSV/PDF sharing from report detail is created on-device (`insights/report-export.ts`) and is separate from account export `/exports`; Google account-export authorization remains unimplemented.

## Development connection

- Set `EXPO_PUBLIC_API_BASE_URL` to a backend URL reachable **from the device**, without `/api/v1`. `localhost` on a physical phone is the phone itself. Android emulator, iOS simulator, and a phone may need different hostnames. Never put tokens or service keys in this public variable.
- Run the backend and verify `/actuator/health` from the same device/network. Current development uses online database/Redis/email via backend configuration; Docker is optional for replacing dependencies locally, not required to launch the app.
- Real user data requires HTTPS. HTTP is only for isolated local development with synthetic accounts and journal content.

Sources: backend `IdentityController`, `UserController`, `JournalController`, `JournalTagController` and their request/response records; `backend/README.md` for validation and paging constraints.

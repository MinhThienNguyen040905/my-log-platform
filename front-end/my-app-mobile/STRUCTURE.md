# MyLog mobile structure

This is the ownership guide for the Expo 57 app, reconciled with source on 2026-12-06. The feature directories below exist; see [PROJECT_STATUS.md](PROJECT_STATUS.md) for verification limits. Create a new directory only when its first real file is needed.

For the delivery sequence and exit criteria, see [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

```text
my-app-mobile/
├── src/
│   ├── app/                       Expo Router screens and navigation
│   │   ├── _layout.tsx            Root providers and session bootstrap
│   │   ├── (auth)/                Login, register, email verification
│   │   ├── (onboarding)/          First-use flow
│   │   └── (app)/                 Signed-in area: Stack of detail screens
│   │       └── (tabs)/            Bottom tabs: journal (with calendar sheet), dashboard (weekly shelf + numbers + 30-day patterns), insights (pinned AI notes + habits + goals), profile
│   ├── features/
│   │   ├── auth/                  Session, auth API, forms
│   │   ├── onboarding/            Profile setup
│   │   ├── journal/               Editor, entries, drafts, tags
│   │   ├── overview/              Dashboard, insight and report API
│   │   ├── insights/              Reports, evidence, thinking patterns and report CSV/PDF sharing
│   │   ├── checkin/               Daily check-in API and UI
│   │   ├── feedback/              Feedback form and API
│   │   ├── safety/                Approved-resource API and support modal
│   │   ├── selfcare/              Goals and habits: API, day rules (`habit-days.ts`), week/month tracker, checklist, pop-ups
│   │   ├── keepsakes/             Letters, small wins, achievements (`/keepsakes`), due-letter card
│   │   ├── mascot/                Mascot panel/picker; `generated.ts` comes from scripts/generate-mascots.mjs
│   │   ├── companion/             Writing companion (chat sheet, state machine, editor wiring)
│   │   ├── calming/               Breathing, ambient sound (`ambient-script.ts` from scripts/generate-ambient.mjs), calm play toys, vent prompt
│   │   └── user/                  Profile, consents, settings
│   ├── components/ui/             Shared native UI (Screen, ScreenHeader, Chip, SegmentedControl, IconButton, Skeleton…)
│   ├── providers/                 App-wide session, query, language, theme
│   ├── lib/
│   │   ├── api/                   Backend HTTP client and error handling
│   │   └── storage/               Secure tokens and local drafts
│   ├── constants/                 Fixed design tokens (`theme.ts`), the three colour themes (`themes.ts`) and Vietnamese labels/colours for backend codes (`labels.ts`)
│   └── types/                     Types used across features only
├── assets/                        Fonts, icons, and images
└── skills/mylog-mobile-design/    Agent instructions for mobile UI work
```

## Ownership

- `src/app/` defines routes, navigation, and screen composition. Put feature logic in `src/features/<feature>/`.
- A feature owns its API functions, state, schemas, types, and UI. Extract to `src/components/` or `src/lib/` only after a concrete cross-feature use appears.
- `src/lib/api/` calls the backend `/api/v1` contract directly from the native app. Next.js `app/api` routes and server cookie helpers in `my-app-web` are web-only.
- Backend owns authorization, safety checks, and data rules. Preserve contract details such as `Idempotency-Key`, `If-Match`, cursor pagination, and supported journal `contentJson`.
- Keep refresh credentials in device secure storage, short-lived access credentials in memory where practical, and drafts in local storage with a deliberate privacy and deletion policy. Never put secrets in `EXPO_PUBLIC_*`, logs, or fixtures.

## First delivery slice

The current flow covers registration/code verification, login/logout and native Google (development build), onboarding, journal list/detail/native rich editor and images, companion/calming tools, daily check-in, dashboard, insights/reports/thinking patterns, self-care and sessions. Account screens also wire password change, feedback, start-over and account export APIs. Presence in source does not establish end-to-end verification. Expo web uses a plain text editor; entries containing `promptQuestion` are read-only on mobile. The email-link flow still needs Universal Links/App Links setup.

Use [skills/mylog-mobile-design/SKILL.md](skills/mylog-mobile-design/SKILL.md) for visual work and [../my-app-web/README.md](../my-app-web/README.md) for current web behavior. Verify actual backend controllers and tests before treating documentation as an implemented contract.

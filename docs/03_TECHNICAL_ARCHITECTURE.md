# 03 — Technical Architecture Document (TAD)

**Product:** Creator Studio  
**Version:** 1.0  
**Date:** 22 December 2026  
**Status:** Architecture baseline and target constraints; not implementation authorization

---

## 1. Executive Summary

Creator Studio is an existing React/TypeScript application with Firebase Authentication and Cloud Firestore, an Express server runtime and Vercel serverless deployment support, direct browser integrations with Google APIs, and server-proxied AI/notification providers.

The proposed product redesign is primarily a **navigation, UI and workflow simplification**. It should reuse the existing data model and service layer wherever possible. Removing pages from the simplified UI must not automatically remove collections, records or backend modules.

This document separates:

- **Current baseline:** facts reported in the static codebase audit supplied on 21 December 2026.
- **Target constraints:** architecture behaviour required by the simplified product.
- **Proposed additions:** features such as richer global search, AI-assisted Notion classification and competitor detail route, which require implementation/design verification.

## 2. Current Technology Stack

The supplied audit identifies the following stack:

| Layer | Current technology |
|---|---|
| Frontend | React 19, TypeScript 7, Vite 8.3 |
| Styling | Tailwind CSS 4, custom Graphite semantic CSS tokens |
| Routing | React Router 7 |
| UI icons/charts | Lucide icons, Recharts 3 |
| Data/auth | Firebase SDK 13.5, Firebase Authentication, Cloud Firestore named database |
| Validation | Zod 4 |
| AI client | `@google/genai` |
| AI/server auth | `jose` for Firebase ID token/JWKS validation |
| Server | Express 4, TypeScript/tsx, esbuild server bundle |
| Import | JSZip, PapaParse, Markdown parsing helpers |
| PWA | `vite-plugin-pwa` |
| Hosting | Vercel and/or Node/Express runtime |
| Tests | Node built-in test runner via `tsx --test` |

The application is a hybrid SPA + Express/serverless architecture.

## 3. Current Repository Structure

Relevant top-level structure:

```text
creator-studio/
├── api/
│   ├── ai.ts
│   ├── notify.ts
│   └── notify/
│       └── status.ts
├── public/
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── types/
│   ├── contexts/
│   ├── hooks/
│   ├── lib/
│   ├── services/
│   ├── data/
│   ├── import/
│   ├── pages/
│   └── components/
├── tests/
├── server.ts
├── vite.config.ts
├── vercel.json
├── firebase-blueprint.json
├── firestore.rules
└── firestore.indexes.json
```

### 3.1 Frontend entry and providers

- `src/main.tsx`: React root.
- `src/App.tsx`: ErrorBoundary, AuthProvider, BrowserRouter, lazy routes, AuthGate and legacy redirects.
- `AuthContext.tsx`: Google sign-in, allowlist handling and in-memory Google OAuth access token.
- `StudioContext.tsx`: channel/video/task/snapshot state, refresh and offline idea queue flushing.
- `NotificationContext.tsx`: current notification processing. The simplified interface intends to hide/remove notification UI; underlying code removal is not implied.
- `AppShell.tsx`: current application shell to be simplified into the floating topbar model.

### 3.2 Data layer

- `repositories.ts`: typed Firestore repository objects.
- `firestoreHelpers.ts`: UID checks, hydration and CRUD/list helper functions.
- `youtubeSync.ts`: channel metadata and upload synchronization.
- `competitorSync.ts`: competitor refresh and metrics.
- `exportImport.ts` and `exportImportUtils.ts`: JSON backup/restore.
- `offlineQueueCore.ts` and `offlineQueue.ts`: offline idea queue.
- `dataCleanup.ts`: cascade deletion/cleanup.

### 3.3 Services

- `aiService.ts`
- `youtubeService.ts`
- `youtubeAnalyticsService.ts`
- `youtubeStudioService.ts`
- `googleDriveService.ts`
- `notifyService.ts`

### 3.4 Page/component ownership

- `DashboardPage.tsx`: target Home page.
- `ChannelPage.tsx`: channel workspace shell and tab routing.
- `VideoDetailPage.tsx`: target Individual Idea workspace.
- `GlobalCalendarPage.tsx`: calendar functionality to be embedded into Home, not necessarily deleted.
- `GlobalTasksPage.tsx`: hidden from simplified UI.
- `ResourceLibraryPage.tsx`: hidden from simplified UI.
- `NotificationsPage.tsx`: hidden from simplified UI.
- `ChannelOverviewPage.tsx`: simplified channel overview.
- `ChannelIdeasPage.tsx`: Ideas page.
- `ChannelCalendarView.tsx`: channel calendar.
- `ChannelCompetitorsTab.tsx`: competitor list/detail behaviour to be redesigned.
- `ChannelSettingsTab.tsx`: channel settings.
- `ChannelImportPage.tsx` and `NotionImportReview.tsx`: existing importer/review flow to extend with AI.

The codebase audit reported 119 files under `src/`. The complete file inventory remains in the audit supplied by the user; this document records architectural ownership rather than repeating every component filename.

## 4. Target Logical Architecture

```mermaid
flowchart TB
  subgraph Client[React SPA]
    Shell[Floating Topbar / Route Shell]
    Pages[Home, Channel, Ideas, Calendar, Competitors, Settings]
    Editors[Idea Title / Description / Script Editor]
    ImportUI[Notion Import Review]
    Contexts[Auth / Studio State]
    Repos[Typed Repository Layer]
    Services[AI / YouTube / Drive Service Clients]
    Shell --> Pages
    Pages --> Editors
    Pages --> ImportUI
    Pages --> Contexts
    Contexts --> Repos
    Pages --> Services
    Editors --> Services
    ImportUI --> Services
  end
  subgraph Server[Express or Serverless API]
    AI[POST /api/ai]
    Notify[Legacy notification API - UI hidden]
    Auth[Firebase ID Token Verification]
    AI --> Auth
  end
  subgraph Cloud[Firebase / Google]
    AuthService[Firebase Authentication]
    DB[(Cloud Firestore - named DB)]
    YT[YouTube Data / Analytics APIs]
    Drive[Google Drive API]
  end
  subgraph Providers[Server-side Providers]
    Gemini[Gemini]
    Groq[Optional Groq fallback]
  end
  Contexts --> AuthService
  Repos --> DB
  Services --> YT
  Services --> Drive
  Services --> AI
  AI --> Gemini
  AI -. 429 fallback when configured .-> Groq
```

The diagram expresses the target logical boundaries; exact call paths should be verified against the current code before implementation.

## 5. Runtime Architecture

### 5.1 Browser SPA

Responsibilities:

- Render responsive UI.
- Maintain authenticated client session.
- Hold short-lived Google OAuth access token in memory for direct Google API calls, as currently audited.
- Query/write user-owned Firestore documents through repositories.
- Call server proxy for AI tasks.
- Parse Notion exports locally before bounded AI classification.
- Maintain local preferences and existing offline idea queue where still needed.

### 5.2 Express server runtime

Current `server.ts` responsibilities:

- Express server.
- Vite middleware for development.
- Production static serving.
- API mounts for health, AI and notification handlers.
- Port default and server build/start process.

### 5.3 Vercel runtime

Current serverless endpoints reported:

- `api/ai.ts`
- `api/notify.ts`
- `api/notify/status.ts`

The audit specifically notes that `/api/health` is defined in `server.ts` but no corresponding `api/health.ts` was identified at audit time. Do not assume parity across deployments. The issue must be verified if health checks remain in use.

### 5.4 Static/PWA

Current PWA setup uses `vite-plugin-pwa`, precaching and outdated-cache cleanup. The audit reports 53 precached entries in the prior Phase 6 build. PWA behaviour must be regression-tested after the shell and route changes.

## 6. Data Model — Current 14 Firestore Collections

All collections are currently reported as UID-owned, with a `userId` field and user-scoped queries/rules. Parent references are checked for ownership in applicable rules.

### 6.1 Collection catalogue

| Collection | Primary entity | Important relationships / fields | Main use |
|---|---|---|---|
| `channels` | Channel | Root entity; identity, stats, description, bible, pillars, links, status, weekly AI review | Channel settings and overview |
| `videos` | Idea/video | `channelId`, stage, title/content fields, `publishAt`, checklist, history, research links, metrics, `notionHash` | Unified idea/video lifecycle |
| `scriptVersions` | Script version | `videoId`, version, source, body, `notionHash` | Script history |
| `thumbnails` | Thumbnail concept | `videoId`, concept, overlay text, image URL, chosen flag | Existing thumbnail metadata; hidden in target UI |
| `assets` | Asset metadata | optional `channelId`/`videoId`, type, link, rights status, license | Existing asset records; hidden in target UI |
| `competitors` | Competitor channel | `channelId`, subscriber count, median views, uploads playlist, watchlist | Competitor tracking |
| `competitorVideos` | Competitor video | `competitorId`, metrics, outlier/trending flags, explanation, saved | Competitor video records |
| `channelSnapshots` | Daily channel snapshot | `channelId`, date, subscribers, views, video count | Historical channel metrics |
| `tasks` | Task | optional channel/video references, title, due date, done | Existing task system; hidden in target UI |
| `activityLogs` | Activity event | `videoId`, type, message | Existing history/audit events |
| `importBatches` | Import batch | `channelId`, status, counts, before snapshots | Notion import commit/undo |
| `channelNotes` | Channel/video note | `channelId`, optional `videoId`, title/body/tags/source | Currently overloaded for notes, sponsor/affiliate/template data |
| `videoReviews` | Video review | `channelId`, `videoId`, window, metrics and observations | Existing reviews; hidden in target UI |
| `sharedLinks` | Public share record | share token, snapshot, include flags, revoke/expiry | Public read-only sharing |

### 6.2 Main relationships

```mermaid
erDiagram
  CHANNELS ||--o{ VIDEOS : contains
  CHANNELS ||--o{ CHANNEL_SNAPSHOTS : snapshots
  CHANNELS ||--o{ COMPETITORS : tracks
  CHANNELS ||--o{ TASKS : optionally_associated
  CHANNELS ||--o{ ASSETS : optionally_associated
  CHANNELS ||--o{ CHANNEL_NOTES : contains
  CHANNELS ||--o{ IMPORT_BATCHES : imports
  VIDEOS ||--o{ SCRIPT_VERSIONS : versions
  VIDEOS ||--o{ THUMBNAILS : concepts
  VIDEOS ||--o{ VIDEO_REVIEWS : reviews
  VIDEOS ||--o{ ACTIVITY_LOGS : history
  VIDEOS ||--o{ SHARED_LINKS : shares
  VIDEOS }o--o{ ASSETS : references
  COMPETITORS ||--o{ COMPETITOR_VIDEOS : contains
```

This diagram is conceptual. Optional relationships and cross-reference details must follow the existing repository/rules implementation.

### 6.3 Unified video entity

The existing `videos` collection spans the production stages rather than separate collections for ideas and published videos. Preserve this unified model unless a separate migration is approved.

Existing 11 stages reported in the audit:

1. Idea
2. Approved
3. Researching
4. Scripting
5. Script Done
6. Production
7. Editing
8. Ready
9. Scheduled
10. Published
11. Analyzed

The new UI proposes a smaller visible status vocabulary: Idea, In Progress, Ready, Planned and Published. This is a display mapping only until exact mapping rules are approved and tested. Do not change stored stages merely to simplify labels.

### 6.4 Candidate field responsibilities

**Channel**
- Identity: name, handle, description, channel URL, avatar/banner references.
- Public statistics: subscriber count, total views, video count and sync metadata.
- Blueprint: niche, category, audience, content pillars, language, region, publishing target/days, keywords.
- Identity: status and user-selected calendar colour.

The current model already contains bible/bibleDetails and pillars in some form. Verify field names and schema before adding new fields.

**Video/Idea**
- `channelId`.
- Working title and public title (verify current exact field names).
- Description/summary/angle/CTA where present.
- Script references through `scriptVersions`.
- Status/stage.
- Planned publish date (`publishAt` in current audit).
- Format, pillar, keywords and tags where supported.
- `notionHash` for idempotent import.

**ScriptVersion**
- `videoId`.
- Version number.
- Source.
- Markdown body.
- Import hash if relevant.

Do not add duplicate fields until existing models are inspected.

### 6.5 Existing collection caps and backup caution

The audit reports list limits, including examples such as 300 videos, 400 scripts, and 500 notes/logs. It warns that export may silently omit records beyond repository `listAll()` limits. The simplified product must preserve export data, but the current backup implementation should be treated as needing verification before relying on it for an unlimited archive. A future paginated export requires cursor/continuation design and explicit completeness checks.

## 7. Security Architecture

### 7.1 Authentication

Current:

- Firebase Google Sign-In popup.
- Firebase ID token used to authenticate server API requests.
- Authenticated routes protected by AuthGate.
- Google OAuth access token for YouTube/Drive scopes held in memory, according to the audit.

Target requirements:

- Preserve Firebase Authentication.
- Require valid authenticated identity for private pages and writes.
- Preserve user ownership checks on every Firestore query/write.
- Public share route remains explicitly constrained to valid share tokens.
- Do not store Google OAuth bearer tokens in localStorage.

### 7.2 Firestore security

Current audit reports:

- Default-deny rules.
- UID-based ownership isolation.
- `hasAll`/`hasOnly` validation patterns.
- `getAfter()` parent ownership checks.
- Immutable `activityLogs` updates.
- Token-gated `sharedLinks` reads.

The audit also identifies shallow validation in nested list validators that inspect only index zero in some cases, and less strict arbitrary map keys on selected video maps. These are findings to verify and address under a separately approved security-hardening task; this specification does not deploy rules.

### 7.3 Allowlist policy

The audit notes that the Firestore rules' `isAllowedEmail()` currently mirrors verified-user checking, while AI allowlisting is conditional and notification secrets fail closed when `ALLOWED_EMAILS` is unset/blank.

The product owner must decide whether Creator Studio is strictly single-owner or open to verified users with isolated workspaces. Do not change server or Firestore allowlist behaviour until this policy is decided.

### 7.4 Public share security

- Share tokens must be sufficiently random.
- A share record must be checked for revocation and expiry.
- Public reads must be token-specific; no public list.
- Only an intentionally constructed snapshot is exposed.
- Avoid exposing private identifiers, email addresses or unrelated fields.

### 7.5 AI security

- AI provider secrets server-side only.
- Verify Firebase ID token on `/api/ai`.
- Zod validation.
- Bounded body size, timeout and rate limit.
- Validate outputs.
- Treat imported content as untrusted data, not system instructions.
- Do not grant AI arbitrary database write capability.

## 8. API Inventory — Current Baseline

| Method/Path | Runtime | Auth | Function |
|---|---|---|---|
| `GET /api/health` | Express `server.ts` according to audit | None | Basic health/config flags; Vercel parity not confirmed |
| `POST /api/ai` | Express + Vercel serverless | Firebase ID token, optional ALLOWED_EMAILS | AI generation proxy |
| `POST /api/notify` | Express + Vercel serverless | Firebase ID token and fail-closed gate for server secrets | External notification dispatch; target UI hidden |
| `GET /api/notify/status` | Express + Vercel serverless wrapper | Firebase ID token | Returns configuration flags |

### 8.1 AI endpoint current safeguards

Audit-reported safeguards:

- RS256 Firebase ID-token verification against Google JWKS.
- 20 requests/minute per UID in an in-memory map.
- 128 KB body limit.
- Zod validation.
- Gemini request with `store: false`.
- 25-second timeout and one transient retry.
- Optional Groq fallback on 429 when configured with an explicit non-Gemini model.

The in-memory rate limit is per warm process, not distributed across all serverless instances. Treat this as a known scaling limitation, not a globally enforced quota.

### 8.2 Proposed AI endpoint extensions

Do not create a new arbitrary AI endpoint per feature. Prefer a bounded task registry behind `/api/ai` with:

- Allowlisted task identifiers.
- Task-specific schemas.
- Explicit maximum input/output sizes.
- Model/provider policy.
- Task-specific output validation.

Potential new task IDs after contract review:

- `descriptionDraft`.
- `notionClassify`.
- `notionFieldMap`.
- `notionDuplicateExplain`.

These are proposed, not confirmed existing tasks.

## 9. External Integrations

### 9.1 Firebase Authentication and Firestore

Primary identity and application persistence layer.

### 9.2 YouTube Data API v3

Current audit describes public reads using API key:

- `channels.list`.
- `playlistItems.list`.
- `videos.list`.

It notes that `search.list` is not used. Local quota tracking is stored in localStorage and uses a Pacific-day date convention in the current implementation.

### 9.3 YouTube Analytics API v2

Direct browser OAuth access for analytics metrics. Token is in memory and may require reauthentication after expiry/reload.

### 9.4 YouTube Studio-related writes

Current service supports metadata updates, resumable draft upload and comment retrieval via OAuth scopes. These capabilities are outside the simplified primary UI but must not be assumed deleted.

### 9.5 Google Drive API v3

Current service supports browsing/searching files, Drive link helpers and six production subfolder creation. The target simplified workflow hides asset management; decide separately whether the Drive code remains dormant, is used only by a future workflow, or is formally deprecated.

### 9.6 AI providers

Gemini primary; optional Groq fallback under current configuration/policy. Provider calls happen server-side.

### 9.7 Notifications

Discord, Telegram and Resend are current integrations reported by the audit. Their user-facing management is removed from the target design. Do not remove provider secrets, endpoint code or stored preferences until dependency and product decisions are complete.

### 9.8 Local import/export

- Notion ZIP/CSV/Markdown parser.
- ChatGPT/text idea parser.
- YouTube Studio CSV parser.
- Full JSON backup/restore.

Notion import is retained and enhanced. Other parsers may be hidden or retained for compatibility.

## 10. Environment Variables — Names Only

The audit identified the following names. Never place secret values in documentation, browser code or user-facing logs.

### Server-only

- `GEMINI_API_KEY`
- `FIREBASE_PROJECT_ID`
- `ALLOWED_EMAILS`
- `MODEL_DEFAULT`
- `GROQ_API_KEY`
- `GROQ_MODEL`
- `DISCORD_WEBHOOK_URL`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- `RESEND_API_KEY`
- `NOTIFICATION_FROM_EMAIL`
- `NOTIFICATION_TO_EMAIL`
- `PORT`
- `NODE_ENV`
- `APP_URL`
- `DISABLE_HMR`

### Client-exposed Vite variables

- `VITE_ALLOWED_EMAILS`
- `VITE_YOUTUBE_API_KEY`

Only non-secret configuration belongs in client-exposed variables. Client-side allowlist configuration is not a security boundary.

## 11. State and Local Storage

The audit reports localStorage use for:

- Theme preference.
- Sidebar preference (becomes obsolete if sidebar is removed; migration/cleanup should be deliberate).
- Ideas/videos view preference.
- Notification preferences/read/sent IDs (may become dormant if notifications UI is removed).
- Offline idea queue.
- Preferred AI model.
- YouTube quota and pagination cursors.
- Production template/checklist fallback data.

Target requirements:

- Persist theme.
- Persist useful Ideas view preference.
- Keep offline idea queue if still used and tested.
- Keep preferred AI model.
- Do not persist Google OAuth access tokens.
- Migrate/retire obsolete sidebar and notification keys only after backward compatibility is considered.

## 12. Target Data Flow

### 12.1 Create idea

1. User selects channel and creates idea.
2. Client validates fields.
3. Existing repository creates a `videos` document linked to channel.
4. Idea appears on Ideas page.
5. Planned date, if entered, appears on Global and Channel Calendar.

### 12.2 Edit script

1. User opens idea.
2. Existing script version/current script is loaded.
3. User edits or pastes content.
4. Debounced autosave writes through existing repository logic.
5. Save status updates truthfully.
6. Version history remains available.

### 12.3 Calendar edit

1. User changes planned date on calendar or idea.
2. One canonical field is updated.
3. Global Calendar, Channel Calendar and Home preview use the same value.
4. UI clearly labels internal planned date versus verified YouTube scheduled date.

### 12.4 Notion import

1. Parse export locally.
2. Deterministic analyser resolves known database/relations.
3. Optional AI classifier suggests relevance/mapping.
4. Validate model references against parsed source IDs and allowed destination fields.
5. User reviews and approves.
6. Existing safe import engine writes idempotent batches.
7. Batch summary and undo are available.

### 12.5 Promote competitor video

1. User opens a competitor video.
2. Selects Add to My Ideas.
3. UI creates a new idea draft with source reference and user-selected channel.
4. User edits title/description before saving or confirms creation.
5. Never copy private information or claim performance data beyond returned public metrics.

## 13. Infrastructure and Deployment

### 13.1 Development

Audit-reported scripts include:

- `dev`: `tsx server.ts`.
- `build:server`: esbuild server bundle.
- `build`: Vite build plus server build.
- `start`: Node production server.
- `preview`: Vite preview.
- `lint`: currently `tsc --noEmit` according to audit.
- `test`: `tsx --test tests/*.test.ts`.

### 13.2 Vercel

- Static frontend output in `dist/`.
- Serverless API functions under `api/`.
- `vercel.json` routing/rewrite config.
- Verify health endpoint parity and route fallback behaviour before relying on it.

### 13.3 Environment setup

Current audit identifies core variables including `VITE_YOUTUBE_API_KEY`, `GEMINI_API_KEY`, and `FIREBASE_PROJECT_ID` for Vercel. Exact deployment requirements must be verified against current environment template and runtime before release.

### 13.4 PWA

Retain PWA compatibility unless explicitly removed from product scope. After navigation changes, verify:

- Manifest and icons.
- Offline shell behaviour.
- Cached route updates.
- Stale chunk recovery.
- Offline idea queue behaviour.

## 14. Testing Strategy

### Existing baseline

The audit reports 8 test files and 27 tests, passing in prior Phase 6 verification. It also reports no React DOM/component suite, no Playwright E2E suite and no Firestore rules emulator tests.

### Target coverage

**Unit tests**
- Status display mapping.
- Date and calendar mapping.
- Search normalization.
- Duplicate detection.
- AI schema validation.
- Notion classification validation.
- Import idempotency.

**Component tests**
- Topbar and Channels dropdown.
- Home channel cards.
- Global Calendar event detail.
- Channel navigation.
- Idea cards and filters.
- Script editor save states and menu.
- Competitor list/detail.
- Notion review screen.

**End-to-end tests**
- Login and Home.
- Open channel from dropdown.
- Create idea and open it.
- Edit/paste/save script.
- Set planned date and verify all calendar surfaces.
- Import Notion export in dry-run/review mode.
- Approve import and verify resulting records.
- Competitor video to idea.
- Public share access and revocation.

**Security tests**
- UID isolation.
- Parent-child ownership checks.
- Public share token restrictions.
- AI request authentication and rate limit.
- Import permission boundary.

## 15. Architecture Decisions Required Before Implementation

1. Owner-only vs verified multi-user access policy.
2. Whether Global Search includes full script bodies and how scripts are indexed.
3. Exact mapping from the existing 11 pipeline stages to simplified visible statuses.
4. Whether `publishAt` remains the canonical internal planned date or needs a separate actual YouTube scheduled timestamp/state.
5. Whether competitor detail is a route or drawer.
6. Whether Google Drive/YouTube upload code remains dormant or is later removed through a deprecation project.
7. How Notion AI processing is chunked and bounded for large exports.
8. Whether AI processing of Notion content is acceptable under the user's privacy expectations and provider configuration.
9. Whether the current single-project Firebase architecture remains sufficient for the next stage.

## 16. Known Audit Caveats (Not a Fresh Verification)

The supplied audit recorded potential issues including:

- Vite image asset references by string path that may fail in production.
- Missing Vercel `api/health.ts` compared with Express health route.
- Backup list limits that may truncate large exports.
- Legacy hardcoded colours in two Notion import files.
- No broad component/E2E/Firestore rule tests.
- Shallow validation of certain nested arrays.
- In-memory OAuth token expiry/re-authentication.
- Per-instance in-memory rate limiting.
- Stale README and monolithic modules.

These are retained as audit findings, not revalidated facts about the current deployed runtime. The redesign project should not silently mix these fixes into UI work without a separate decision.

## 17. Implementation Guardrails

- Inspect exact current code before editing.
- Do not rebuild from scratch.
- Do not modify schemas/rules without explicit approval and migration plan.
- Do not delete collections because their pages are hidden.
- Do not delete existing share data.
- Do not break the current unified video lifecycle.
- Keep route and data compatibility where practical.
- Make UI changes in small, reviewable increments.
- Verify builds, tests and real browser behaviour before declaring completion.

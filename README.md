# Channel Studio

Personal multi-channel YouTube production system built with **React + TypeScript + Vite**, **Tailwind CSS v4**, **React Router v7**, **Firebase (Auth + Firestore)**, **Recharts**, **PWA offline support**, and **server-side Gemini AI** (`@google/genai`).

## Features

- **Dashboard (`/`)**: Responsive channel card grid with upload cadence alerts and a **Next 7 days** upcoming strip.
- **Channel Overview (`/channel/:id/overview`)**: Banner (with gradient fallback), avatar, handle, stats (respecting hidden subscriber counts), expandable description, auto + manual link chips, live YouTube sync, and latest 12 cached videos.
- **Ideas (`/channel/:id/ideas`)**: Card grid and drag-and-drop Board views with filters (stage, priority, format, search), sorting, and quick/full idea creation.
- **Idea Detail (`/channel/:id/ideas/:videoId`)**: Sticky header with debounced autosave and tabbed sections: **Brief**, **Script** (versioned + AI drafting), **Thumbnails**, **Research**, **Edit notes**, **Publish**, **Metrics**, and **Assets**.
- **Videos (`/channel/:id/videos`)**: Grid and scrollable Table views for published videos with approximate Short/Long labels, engagement %, sorting, and incremental YouTube playlist pagination.
- **Calendar (`/channel/:id/calendar`)**: Per-channel Month and Week views (plus mobile agenda list), drag-and-drop rescheduling, **Unscheduled** panel, upload-day highlights, and collapsed past-day published chips.
- **Competitors (`/channel/:id/competitors`)**: Resolve channels via `channels.list`, fetch latest 50 uploads via `playlistItems.list` + `videos.list`, score outliers and trending videos, generate AI outlier explanations, and turn outliers into ideas.
- **Analytics (`/channel/:id/analytics`)**: KPI cards, snapshot growth chart, video performance breakdowns, pipeline bottleneck metrics, and aggregated weekly AI review.
- **Assets (`/channel/:id/assets`)**: Reusable and per-video link library with type filters, tag search, copy/open actions, and edit/delete modals.
- **Channel Settings (`/channel/:id/settings`)**: Read-only synced metadata, structured channel bible (injected into every AI prompt), upload schedule, goals, manual links, status/color, and cascade channel deletion.
- **App Settings (`/settings`)**: Profile and allowlist status, System/Light/Dark appearance, default AI model + **Test AI**, live **Connections** checks (Firebase, YouTube API key, Gemini), browser-local YouTube quota estimate, full 10-collection JSON export/import, demo data seeding, typed-confirmation danger zone, keyboard shortcuts, and version/build info.

## Folder Structure

```
/
├── api/
│   └── ai.ts                  # Vercel serverless endpoint (POST /api/ai): Firebase JWT auth, Gemini, Groq 429 fallback
├── server.ts                  # Express + Vite dev/preview server mounting /api/health & shared /api/ai handler
├── firestore.rules            # Default-deny Firestore rules with allowlist, userId checks & schema validation
├── firestore.indexes.json     # Composite Firestore indexes
├── firebase-blueprint.json    # Data model blueprint
├── public/                    # PWA icons and static assets
├── src/
│   ├── data/                  # Repositories, YouTube sync, competitor sync, export/import, cleanup, demo seeder
│   ├── services/
│   │   ├── aiService.ts       # Authenticated AI client calling /api/ai with Firebase ID token
│   │   └── youtubeService.ts  # YouTube Data API v3 client (channels.list, playlistItems.list, videos.list) + quota estimator
│   ├── contexts/              # AuthContext (Google Sign-In + allowlist) & StudioContext
│   ├── components/            # AppShell, modals, assets, dashboard, settings, channel/*, video/*, ui/*
│   ├── pages/                 # Dashboard, Channel, VideoDetail, Settings, Login, NotFound
│   ├── hooks/                 # useTheme, usePWAInstall, useOnlineStatus
│   ├── lib/                   # firebase.ts, constants.ts, channelLinks.ts, utils.ts
│   └── types/models.ts        # Domain models
```

## Setup & Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your environment variables (see below).
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`. The Express server serves both the Vite frontend and the `/api/health` + `/api/ai` routes on port 3000.

To verify types and production build:
```bash
npm run lint
npm run build
```

## Environment Variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server only | Gemini API key used by `/api/ai` via `@google/genai` (never exposed to the browser). |
| `GROQ_API_KEY` | Server only (optional) | Optional Groq API key used as an OpenAI-compatible fallback when Gemini returns `429`. |
| `ALLOWED_EMAILS` | Server only | Comma-separated verified Google emails allowed to call `/api/ai` (must NOT use `VITE_`). |
| `FIREBASE_PROJECT_ID` | Server only | Firebase project ID used by `/api/ai` to verify Firebase ID tokens (`issuer` and `audience`). |
| `MODEL_DEFAULT` | Server only | Default model name used by `/api/ai` when a request omits `model` (no model name is hardcoded on the server). |
| `GROQ_MODEL` | Server only (optional) | Optional model name override for Groq fallback requests. |
| `VITE_ALLOWED_EMAILS` | Client build | Comma-separated verified Google emails allowed in the client sign-in gate (keep in sync with `ALLOWED_EMAILS`). |
| `VITE_YOUTUBE_API_KEY` | Client build | YouTube Data API v3 key for channel lookups, uploads sync, and competitor tracking. Restrict by HTTP referrer and API (`YouTube Data API v3`) in Google Cloud Console. |
| `APP_URL` | Server | Hosted application URL. |

> **Never commit `.env` or secret keys.** Never prefix AI keys with `VITE_`; only `VITE_*` variables are included in the browser bundle.

## Firebase Setup

1. Ensure `firebase-applet-config.json` points to your Firebase project and named Firestore database:
   - Project ID: `independent-archery-vmbw7`
   - Firestore Database ID: `ai-studio-channelstudio-eb7b4eb8-ad11-4d03-b24c-1c823713d645`
2. Enable **Authentication → Sign-in method → Google** in Firebase Console.
3. Authorize your local and deployed domains under **Authentication → Settings → Authorized domains**.
4. Publish `firestore.rules` to the **named** database (not `(default)`):
   - In **Firebase Console → Firestore Database**, switch the database dropdown at the top to `ai-studio-channelstudio-eb7b4eb8-ad11-4d03-b24c-1c823713d645`.
   - Open the **Rules** tab, paste the contents of `firestore.rules`, and click **Publish**.
   - Update the email list inside `isAllowedEmail()` to match your `VITE_ALLOWED_EMAILS`.
5. Optionally lint rules locally before publishing:
   ```bash
   npx eslint firestore.rules
   ```
6. Deploy composite indexes if running your own project via Firebase CLI:
   ```bash
   firebase deploy --only firestore:indexes
   ```

## Deploy to Vercel

1. Push the repository to GitHub.
2. Import the repository into **Vercel**:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. Add Environment Variables in **Vercel → Project Settings → Environment Variables**:
   - **Server-only (required for `/api/ai`)**:
     - `GEMINI_API_KEY`
     - `ALLOWED_EMAILS`
     - `FIREBASE_PROJECT_ID`
     - `MODEL_DEFAULT`
   - **Server-only (optional)**:
     - `GROQ_API_KEY` (fallback when Gemini returns `429`)
     - `GROQ_MODEL` (optional model override for Groq fallback)
   - **Client build (`VITE_*`)**:
     - `VITE_ALLOWED_EMAILS`
     - `VITE_YOUTUBE_API_KEY`
4. **Serverless API**: Vercel automatically deploys `api/ai.ts` as the `POST /api/ai` serverless function (authenticated via `Authorization: Bearer <Firebase ID token>`). Keep each AI request small; long workflows should make sequential small requests from the client. (Note: `/api/health` is served by `server.ts` in local/Node hosting; AI calls go directly to `/api/ai`.)
5. Add your Vercel production URL to:
   - **Firebase Console → Authentication → Settings → Authorized domains**
   - **Google Cloud Console → Credentials → your YouTube API key → HTTP referrer restrictions** (`https://your-app.vercel.app/*`).

## Keyboard Shortcuts

- `N` — Quick add idea
- `/` — Focus search bar
- `G` then `D` — Go to dashboard
- `Esc` — Close open menu or popover

## Known Limitations

- **Client-side YouTube API calls**: Syncing runs from the browser using `VITE_YOUTUBE_API_KEY`. It avoids `search.list` (uses only `channels.list`, `playlistItems.list`, and `videos.list`, 1 quota unit per call), and tracks only a **per-browser daily quota estimate** in `localStorage`. Automated background polling requires a server-side job.
- **Approximate Short/Long classification**: The YouTube Data API v3 does not expose a dedicated Shorts flag; published videos are labeled `Short` when duration is `≤ 180s` and `Long` otherwise.
- **Private YouTube Analytics OAuth**: Retention, CTR, impressions, and revenue from YouTube Analytics API are not connected; metrics can be entered manually per video.
- **Link-based assets and thumbnails**: Assets and thumbnail options store URLs/links only (no direct binary file uploads to Cloud Storage).
- **Allowlist maintenance**: `VITE_ALLOWED_EMAILS` (UI) and `isAllowedEmail()` inside `firestore.rules` (database) are maintained separately—keep both in sync whenever changing allowed emails.
- **Export/import scope**: JSON backups cover all 10 collections (`channels`, `videos`, `scriptVersions`, `thumbnails`, `assets`, `competitors`, `competitorVideos`, `channelSnapshots`, `tasks`, `activityLogs`), subject to per-collection repository query limits.
#   C r e a t o r - S t u d i o  
 
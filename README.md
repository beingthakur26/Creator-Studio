# Channel Studio

Personal multi-channel YouTube production system built with **React + TypeScript + Vite**, **Tailwind CSS**, **React Router**, **Firebase (Auth + Firestore)**, **PWA offline support**, and **server-side Gemini AI** (`@google/genai`).

## Folder Structure

```
/
├── server.ts                  # Express + Vite server & /api/ai/generate (Gemini Interactions API)
├── firestore.rules            # Hardened Firestore security rules (per-user isolation + schema checks)
├── firestore.indexes.json     # Composite Firestore indexes
├── firebase-blueprint.json    # Data model blueprint (intermediate representation)
├── public/                    # PWA icons (SVG, 192/512 PNG, maskable 512, apple-touch-icon)
├── src/
│   ├── data/                  # Repository layer (all Firestore access), offline queue, demo seeder, JSON export/import
│   ├── services/
│   │   ├── aiService.ts       # AI task client calling /api/ai/generate with zod validation
│   │   └── youtubeService.ts  # Phase 2/3 YouTube Data API v3 & Analytics typed stub
│   ├── contexts/              # AuthContext (Google Sign-In + allowlist) & StudioContext
│   ├── components/            # AppShell, QuickAddModal, AddChannelModal, channel/*, video/*, ui/*
│   ├── pages/                 # Dashboard, Channel, VideoDetail, Calendar, Competitors, Stats, Settings, Login
│   ├── hooks/                 # useTheme, usePWAInstall, useOnlineStatus
│   ├── lib/                   # firebase.ts, constants.ts, utils.ts
│   └── types/models.ts        # Strict TypeScript domain models
```

## Environment Variables

Copy `.env.example` to `.env` and fill in:

| Variable | Where | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server only | Gemini API key used by `server.ts` for `/api/ai/generate` (never exposed to the browser) |
| `VITE_ALLOWED_EMAILS` | Client build | Comma-separated Google emails allowed to sign in (e.g. `you@gmail.com`). Everyone else sees **Access denied**. |
| `VITE_YOUTUBE_API_KEY` | Client (Phase 2) | Public YouTube Data API v3 key for channel/uploads lookups. Restrict by HTTP referrer in Google Cloud Console. |
| `APP_URL` | Server | Hosted application URL |

> **Security note on `VITE_YOUTUBE_API_KEY`:** Restrict the key in Google Cloud Console → **Credentials** by **HTTP referrer** (your domain + localhost) and **API restriction** (`YouTube Data API v3` only). Background or scheduled sync requires a backend job/Cloud Function so credentials stay server-side.

## Firebase Setup

1. Create a Firebase project (or use the project provisioned automatically in AI Studio via `firebase-applet-config.json`).
2. Enable **Authentication → Sign-in method → Google**.
3. Create a **Firestore** database (matching `firestoreDatabaseId` in `firebase-applet-config.json`).
4. Deploy security rules and indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
5. Review and customize `firestore.rules` before sharing the app broadly.

## Local Development

```bash
npm install
npm run dev
```

The Express server starts on `http://localhost:3000` with Vite middleware and `/api/ai/generate`.

## First Launch & Demo Data

1. Sign in with Google.
2. Open **Settings → Load demo data** to seed 5 realistic channels, 15 videos across all 11 stages, 6 competitors, growth snapshots, assets, and overdue tasks.
3. Keyboard shortcuts on desktop:
   - `N` — Quick Add Idea
   - `/` — Focus global search
   - `G` then `D` — Return to Dashboard

## Export to GitHub & Deploy to Vercel

1. Push the repository to GitHub (in AI Studio, use Export to GitHub or `git push`).
2. Import into Vercel:
   - Set Framework Preset to **Vite**.
   - Configure `GEMINI_API_KEY`, `VITE_ALLOWED_EMAILS`, and optional `VITE_YOUTUBE_API_KEY` in Vercel Environment Variables.
   - Note: For production AI routes on Vercel, expose `/api/ai/generate` as a Vercel Serverless Function (or deploy the Express `server.ts` on Cloud Run / Render / Fly.io so both the frontend and `/api/ai/generate` run together).

## Known Limitations (Phase 1)

- **YouTube Data API v3 sync** (`src/services/youtubeService.ts`) is stubbed with typed interfaces and `TODO(Phase 2)` markers. Channels and competitors are created manually or via demo data for now.
- **Private YouTube Analytics OAuth** (`youtube.readonly`, `yt-analytics.readonly`) is planned for Phase 3.
- **Thumbnail artwork storage** currently stores URLs/external links (no direct Firebase Storage binary upload yet).
- **Competitor refresh & background sync** require Phase 2 API wiring (and a scheduled backend job for hands-off polling).
- **Allowlist enforcement** runs in the client UI against `VITE_ALLOWED_EMAILS`; Firestore rules strictly isolate every document by `userId == request.auth.uid` and require `email_verified == true`. Before multi-user expansion, also enforce allowlisting or tenant membership inside Firestore rules or Auth blocking functions.

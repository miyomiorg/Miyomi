# Developer Guide — Miyomi

Miyomi is a community-run directory for discovering Anime, Manga, and Light Novel **apps**, **extensions**, and **guides**. It does not host content — it organizes and presents public tools in a clean, searchable way.

For a list of changes across versions, see [CHANGELOG.md](CHANGELOG.md).
If you are an AI agent, read [AGENTS.md](AGENTS.md) first.

---

## 🏗️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, TypeScript, Vite |
| **Styling** | Tailwind CSS 4 |
| **UI Components** | Radix UI primitives, shadcn-style components |
| **Rich Text** | TipTap editor (admin) |
| **API** | [Hono](https://hono.dev) on Cloudflare Workers (`worker/`) |
| **Database** | Cloudflare D1 (SQLite) via [Drizzle ORM](https://orm.drizzle.team) |
| **Media (optional)** | R2 for editorial images, optional self-hosted CDN (see [Media / CDN](#-media--cdn)) |
| **Auth** | Password and two-factor admin login, JWT session cookie (`SESSION_SECRET`) |
| **Hosting** | Cloudflare Workers (single Worker serves API + SPA + SEO) |
| **CAPTCHA** | Cloudflare Turnstile |
| **SEO** | Edge-rendered meta/OG tags + `/sitemap.xml` from the Worker |
| **Animations** | Motion (framer-motion) |

> The project migrated off Supabase. There is **no** `@supabase/supabase-js`
> anywhere in the codebase or the frontend bundle.

---

## 📁 Project Structure

```
Miyomi/
├── worker/                     # Cloudflare Worker (API + SEO + assets)
│   ├── index.ts                # Entry: mounts /api, SEO, sitemap, ASSETS
│   ├── env.d.ts                # Worker bindings (DB, ASSETS, secrets)
│   ├── db/
│   │   ├── schema.ts           # Drizzle schema — the source of truth
│   │   └── drizzle/            # Generated SQL migrations + journal
│   ├── lib/                    # auth, http envelope, rate-limit, cron, compat, cdn
│   └── routes/
│       ├── public/             # Unauthenticated /api/* (apps, guides, likes…)
│       ├── admin/              # Session-guarded /api/admin/*
│       └── pages/              # SEO-injected HTML + sitemap.xml
├── src/                        # React SPA
│   ├── components/             # UI (admin/, forms/, ui/, backgrounds/)
│   ├── context/                # React contexts (likes)
│   ├── hooks/                  # Data hooks (fetch the API)
│   ├── integrations/           # (removed — see src/types/db.ts)
│   ├── types/                  # generated row types (db.ts) — types only
│   ├── pages/                  # Route pages (admin/ = dashboard)
│   ├── services/api/           # Typed fetch client for the Hono API
│   └── utils/                  # Helpers
├── scripts/                    # Build + maintenance + verification scripts
├── drizzle.config.ts           # Drizzle Kit config
├── wrangler.toml               # Worker, D1, ASSETS bindings
└── vite.config.ts              # Dev proxy: /api → http://localhost:8787
```

---

## 🔄 Architecture

A **single Cloudflare Worker** serves everything:

```
Browser ──/api/*──▶ Worker (Hono) ──Drizzle──▶ D1 (SQLite)
        ──/*─────▶ Worker ──▶ ASSETS (Vite build) with SEO tags injected
```

- **API**: Hono routers under `worker/routes/`. Every response uses the envelope
  `{ success: true, data }` or `{ success: false, error }`.
- **Content lists** paginate as `{ items, total }`; the SPA unwraps via `collectPages`.
- **SEO**: `worker/routes/pages/seo.ts` injects per-route meta/OG/JSON-LD into
  `dist/index.html`; `sitemap.ts` renders `/sitemap.xml`. Both query D1 directly.
- **Assets**: `wrangler.toml` `[assets]` points at `./dist` via the `ASSETS` binding.
- **Frontend data**: all calls go through `src/services/api/*` (typed `fetch`), never
  a database SDK.

### Key hooks

| Hook | Purpose |
|---|---|
| `useApp` / `useExtension` | Single item details |
| `useGlobalSearch` | Search across apps + extensions |
| `useAuth` / `useAdmin` | Admin session + role |
| `useDonations` | Donation data |
| `useBlogPosts` / `useBlogPost` | Blog content |
| `useGitHubRelease` / `useGitHubLastCommit` | GitHub metadata |
| `useThemeEngine` | Dynamic theme system |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 22.18+** (native TypeScript execution and SQLite verification scripts)
- A [Cloudflare](https://cloudflare.com) account (Workers, D1, Turnstile)
- Optional: the production DB backup for realistic local data

### 1. Install

```bash
git clone https://github.com/miyomiorg/Miyomi.git
cd Miyomi
npm install
```

### 2. Configuration — ONE place

All Miyomi configuration lives in **Cloudflare**, not in scattered dotfiles:

| What | Where |
|---|---|
| Non-secret config (`SITE_URL`, `VITE_TURNSTILE_SITE_KEY`, `CF_ZONE_ID`, …) | `wrangler.toml` → `[vars]` |
| Secrets (`SESSION_SECRET`, `TURNSTILE_SECRET_KEY`, `CF_API_TOKEN`) | `npx wrangler secret put <NAME>` (production) |

The frontend build (`vite.config.ts`) and the OG generator read `[vars]` from
`wrangler.toml`, so there is no separate `.env` for `VITE_*` keys and they can
never drift from the Worker's runtime config.

- `wrangler secret put --local <NAME>` writes local-dev secrets into `.dev.vars`
  (used by `npm run dev:worker`); it is gitignored.
- `.env` is **local developer tooling only** — Drizzle Kit's `db:studio`/`db:push`
  credentials (`CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_D1_TOKEN`) and legacy
  Supabase migration scripts. It is not used at runtime or for the build.

# Secrets in use:
#   npx wrangler secret put SESSION_SECRET          # ≥32 char JWT signing key
#   npx wrangler secret put TURNSTILE_SECRET_KEY    # matches VITE_TURNSTILE_SITE_KEY
#   npx wrangler secret put CF_API_TOKEN            # Cloudflare API token (Analytics:Read + Zone:Read) for /api/stats
#   npx wrangler secret put TELEGRAM_BOT_TOKEN      # @BotFather bot token for admin notifications
#
# Global Telegram chat ids live in wrangler.toml [vars] → TELEGRAM_CHAT_IDS
# (comma-separated). Each admin can additionally set their own chat id in
# Settings → Telegram Notifications; it is appended to the global list.

`CF_ZONE_ID` (the `miyomi.app` zone id) is **not** a secret — it already lives in
`wrangler.toml [vars]`. A `CF_API_TOKEN` is created in the Cloudflare dashboard
(My Profile → API Tokens) with **Analytics: Read** and **Zone: Read** on
`miyomi.app`, then set with the command above.

### 3. Database (local D1)

```bash
npm run d1:migrate:local     # apply Drizzle migrations to the local D1
npm run seed:local           # add a local dev admin (does NOT wipe data)
npm run db:seed:synthetic    # ⚠️ wipes local data, inserts throwaway samples
```

Local dev login (after `seed:local`): `admin@miyomi.local` / `MiomiLocal123!`

### 4. Run

```bash
npm run dev:worker   # Worker + D1 on http://localhost:8787
npm run dev          # Vite SPA on http://localhost:8080 (proxies /api → :8787)
```

> Local dev reads the production Turnstile site key from `wrangler.toml`, which
> does not work on `localhost`. Skip the widget while developing:
>
> ```powershell
> $env:VITE_DISABLE_TURNSTILE = 'true'
> npm run dev
> ```
>
> The local Worker has no `TURNSTILE_SECRET_KEY`, so it skips verification.

> ⚠️ Run **one** `wrangler dev` at a time — two instances sharing the local D1 file
> cause `SQLITE_BUSY`.

**Developing against production data.** Use `npm run dev:worker:remote` instead of
`npm run dev:worker` (then `npm run dev` as usual). The Worker still runs locally,
but its `DB` binding is a [remote binding](https://developers.cloudflare.com/workers/development-testing/#remote-bindings)
to the real D1 database. `scripts/dev-remote.mjs` writes a temporary, gitignored
`wrangler.remote-data.toml` (a copy of `wrangler.toml` with `remote = true` on the
D1 binding), so `wrangler.toml` stays the only config source. Requires
`wrangler login`.

> ⚠️ Every write in that session (admin edits, likes, submissions, feedback) changes
> **live** data, and Telegram notifications go to the real channels. Use
> `wrangler dev --remote` only as a last resort — it uploads `dist/` as a preview and
> currently fails with `code: 10013`.

### 5. Verify & Build

```bash
npm run verify:worker        # end-to-end API checks against the local Worker
npm run verify:2fa           # staged-login / enrolment / gate circuit
npm run verify:analytics     # admin analytics endpoint (needs CF creds in .dev.vars)
npm run test:import          # isolated importer regression tests (no real data)
npm run verify:cron          # isolated scheduled-cleanup retention checks
npm run build                # Vite build only; skips OG images during development
npm run build:release        # release preparation: Vite + OG image generation
npm run deploy:worker        # wrangler deploy
```

Before deploying: `npx tsc -p tsconfig.worker.json` and `npx tsc -p tsconfig.app.json`
should pass, and `npm run build` should succeed.

### 6. Secrets for production

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put CF_API_TOKEN
```

`CF_ZONE_ID` and the Turnstile site key are non-secret and live in
`wrangler.toml [vars]`.

### Admin CLI (production-capable)

Two CLI tools **intentionally** write to the production D1 database and require
`wrangler login` (or `CLOUDFLARE_API_TOKEN`):

- `node scripts/create-admin.mjs <email> <password>` — create a new super admin
- `node scripts/reset-admin-password.mjs <email>` — reset a password and clear
  that account's two-factor secret (lost-authenticator recovery)

Both escape their SQL string inputs and run only single INSERT/UPDATE
statements. The verification suites (`verify-*`) are pinned to localhost and
refuse to run against any other host.

---

## Listing discussions

Use an isolated D1 database and HTTPS origin for staging. The standard branch
preview shares production D1 and is unsuitable for writing test comments.
`npm run verify:security` runs the Worker with disposable SQLite and mocked
OAuth and Turnstile responses. It never signs in to a real provider.

New comments, replies and edits use the existing 0011 schema. The Worker sets
`hidden = 1` and prefixes the validated topic with `pending:` in the same
write. Approval removes the prefix and unhides the row. Rejection removes
only the prefix. Existing hidden rows remain rejected. No backfill is required.
An edited root hides its thread until approved. Deleting a root redacts its
text and leaves a placeholder only while published replies exist.
Reader blocks prevent participation and new approvals without unpublishing
existing posts. Reports remain open until explicitly dismissed.

### Release checklist for the Worker owner

1. Check that Wrangler is connected to the account hosting `miyomi`, that
   `miyomi-db` matches the binding in `wrangler.toml`, and that
   `npx wrangler d1 migrations list miyomi-db --remote` shows only the expected
   migration. Check the recovery point before applying `npm run d1:migrate:remote`.
   Confirm `0011_listing_comments.sql` was applied. It adds four tables and indexes.
2. Register confidential web clients with these exact return URLs for production.
   Use separate credentials and hostnames for testing.

| Provider | Redirect URL | Worker bindings |
| --- | --- | --- |
| [Google](https://console.cloud.google.com/auth/clients) | `https://miyomi.app/api/discussion/callback/google` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| [Discord](https://discord.com/developers/applications) | `https://miyomi.app/api/discussion/callback/discord` | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` |

3. Enable Google and Discord, or start with either one. Only providers with both
   credentials appear. Google uses the `openid` scope and Discord uses `identify`.
   No Discord bot or dedicated IP is needed. Provider tokens are discarded after identification.
4. Store both credentials for each enabled provider as Worker secrets, plus `COMMENTS_SECRET`
   (generate a new random 32-byte secret encoded as hex, independent of
   `SESSION_SECRET`). Keep it stable. Changing it changes reader identities,
   breaks ownership continuity and resets the association with existing bans.
   Use Cloudflare's encrypted secrets UI or `npx wrangler secret put NAME`
   interactively. Never use a VITE_ prefix or commit credentials. Confirm
   `SITE_URL`, `VITE_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are for
   this host.
5. Before release, run both type checks, `npx vitest run`, `npm run verify:security`,
   `npm run verify:cron` and the release build. Test sign-in and cancellation
   for each enabled provider on staging. Verify draft restoration,
   logout, post/edit/delete, replies, reports and Turnstile there.
   Deploy via the normal workflow below after checks pass. On production,
   check an approved app and extension read-only, the sign-in options,
   and `/admin/comments` with a two-factor protected administrator.
6. Moderators need Reports read access for the queue and Reports write
   access to hide, restore or dismiss. Admins can block participation per
   reader account. A block leaves existing posts visible until hidden.
   Roll back to the previous Worker version if needed. Keep the additive
   tables and identity secret intact.

## ☁️ Deployment

The production D1 database and Worker are live on `miyomi.app`; deployment is
documented below.

Before the first deployment with community ratings, review pending D1 migrations
and run `npm run d1:migrate:remote` against the intended database. Confirm
`0009_ratings.sql` has applied before deploying the Worker. Voting and admin
deletion of apps and extensions use the new table. Existing likes stay intact.
Ratings use the existing `SESSION_SECRET` to sign a separate browser cookie.

For automatic extension dates, apply `0010_extension_updates.sql` to the
Worker's D1 database before release. It adds a cache table without changing any
existing listing or rating. The scheduled handler at minutes 7 and 37 UTC
checks up to 15 distinct public GitHub sources, oldest checks first. Shared
catalogues use one lookup. Larger directories take multiple runs. A GitHub
rate limit ends the batch early. The last successful result remains eligible
for seven days. No GitHub token is needed.

When a detail page has no usable scheduled result, including while migration
0010 is pending, the Worker can check the approved source on demand. It skips
recent scheduled attempts for 15 minutes and allows 1.8 seconds for GitHub.
Each edge location caches successful checks for one hour and misses for
15 minutes. These checks never write to D1 or change the editor's date.

In the admin extension editor, Automatic uses a recognized GitHub catalogue
from the install buttons, including raw files and jsDelivr mirrors. For a
project without a detected catalogue it can use the latest published release.
For other feeds choose an explicit GitHub file, a manual date, or source
activity. Source activity is always labelled separately. The listing's saved
date is the fallback. Without a usable date the date line is hidden.
Discontinued listings can recommend another approved active extension.

Run `npm run verify:cron` for isolated scheduled checks. A local Wrangler
instance with `--test-scheduled` can exercise the trigger using cron
`7,37 * * * *`. Use a disposable local D1 database for these checks.

Single Worker deployment (after database and secrets are configured):

1. `npm run build:release` (produces `dist/` incl. OG images)
2. `npm run deploy:worker` (`wrangler deploy`)

Before the domain serves the new API, build OG images using the local migrated
Worker. In PowerShell, with one `npm run dev:worker` instance running:

```powershell
$env:OG_API_URL = 'http://127.0.0.1:8787'
npm run build:release
```

`VITE_TURNSTILE_SITE_KEY` must be available to Vite at build time; a Wrangler
runtime variable alone does not configure the frontend bundle. Attach the
production custom domain to the Worker after verifying the deployment URL.

Regular `npm run dev` and `npm run build` do not generate OG images. Use
`build:release` for a release, or `og:generate` to regenerate images explicitly.

`wrangler.toml` binds:

- `DB` → D1 database `miyomi-db`
- `ASSETS` → `./dist`

The MIYOMI_MEDIA R2 binding stores article images and thumbnails. For other integrations, see [Media / CDN](#-media--cdn).

### Worker Preview deployments

Cloudflare branch builds use `npm run build` followed by `npx wrangler preview`.
The `[previews.vars]` and `[[previews.d1_databases]]` blocks in `wrangler.toml`
are required: Previews do not inherit production variables or bindings. Previews
intentionally bind the production D1 database so UI/behavior changes can be
validated against real content — they read the same data as production, so be
careful when testing anything that writes:

```bash
npm run build
npx wrangler preview
```

Assets stay top-level. The warning about Cron Triggers is expected because
Previews do not run production scheduled jobs. Preview secrets are configured
separately via `wrangler preview base-config secret put`; production secrets are
not inherited (admin login, Telegram, Turnstile verification won't work in a
Preview until those secrets are added). Turnstile's configured site key also
needs to permit the Preview hostname for form testing.

---

## 🖼️ Media / CDN

Directory icons and OG images are scraped from each item's own
source (GitHub etc.), and social images are generated at build time into
`dist/og/**`, served by the Worker through `ASSETS`.

### App screenshots

In **Admin → Apps → Edit App → Screenshots**, choose up to three images.
**Find screenshots** checks the linked public GitHub repository (Android
Fastlane en-US, screenshots and docs/screenshots directories) and same-origin
images on the official website. The editor makes anonymous browser requests
only on demand. If a site blocks cross-origin reads or redirects, use a manual
upload. Choose images you have permission to publish.

**Save App** uploads new WebP pairs through `/api/admin/app-screens` using the
existing authenticated app-write and CSRF checks. The browser must support
WebP encoding. Thumbnails are limited to 480 px and 32 KiB, larger images
to 1920 px and 512 KiB. The existing MIYOMI_MEDIA binding stores immutable
files under `apps/screens/`. Uploaded files are accessible by CDN URL even
if saving the listing later fails. Removing a screenshot unlinks it. It
does not delete the underlying files. Check for references before any cleanup.

The app editor sends an ordered `screenshots` array of IDs and optional alt
text. Omission preserves the gallery and an empty array clears it. The Worker
verifies new pairs and stores the result in app metadata. Public visitors
load only the thumbnails when the strip becomes visible and the selected
large image on request.

### Article and thumbnail uploads

The editor posts PNG, JPEG or WebP images up to 8 MB to
`/api/admin/article-images`. The route requires a two-factor admin session,
blog write permission and CSRF validation. The MIYOMI_MEDIA binding stores
uploads in the miyomi R2 bucket under articles/ with random filenames.
The bucket must belong to the deploying Worker account and serve objects
at https://cdn.miyomi.app. Each upload becomes publicly accessible by URL,
even for drafts. Existing articles keep their stored URLs.

Local Wrangler uses simulated R2 storage. A local object will not appear on
the public CDN. Deployments without the binding can use the IMGBB_API_KEY
Worker secret instead. Editors can also paste hosted URLs.
There is no Telegram bot requirement.

### Optional self-hosted CDN

A self-hosted media CDN is available for separate integrations:

- **Host:** `https://cdn-bevore.misfits.workers.dev`
- **What it is:** a personal Google Drive → Cloudflare Worker proxy (built by
  `tas33n`) with an upload API and dashboard.
- **Client:** [`worker/lib/cdn.ts`](worker/lib/cdn.ts) — `cdnUpload()`,
  `cdnFileUrl()`, `cdnConfigured()`.
- **Config (optional):** `CDN_BASE_URL` + `CDN_API_KEY`
  (`npx wrangler secret put CDN_API_KEY`). When unset the client is dormant.

### Upload API

```bash
curl -X POST https://cdn-bevore.misfits.workers.dev/api/files \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@image.jpg" \
  -F 'metadata={"name":"image.jpg"}'
```

Response:

```json
{
  "status": "success",
  "data": {
    "kind": "drive#file",
    "id": "1yjInKBrrl0swNMXAWK5gOMn538zR2NMw",
    "name": "SaveSora_video_1762868282102.mp4",
    "mimeType": "video/mp4",
    "rawUrl": "https://cdn-bevore.misfits.workers.dev/files/1yjInKBrrl0swNMXAWK5gOMn538zR2NMw"
  }
}
```

Store `data.rawUrl` in `apps.icon_url` / `og_image_url` (or `metadata`) and render
it directly.

> Delete/list endpoints are **not** documented in this repo — confirm them from the
> CDN's own API docs before using them.

---

## 🗃️ Database

Drizzle schema: `worker/db/schema.ts`. Migrations: `worker/db/drizzle/`
(`npm run db:generate` after schema changes, then `npm run d1:migrate:local`).

Main table groups:

- **Content:** `apps`, `extensions`, `guides`, `faqs`, `blog_posts`
- **Community:** `submissions`, `public_edit_suggestions`, `likes`, `reports`, `feedbacks`
- **Admin:** `admins`, `user_roles`, `moderator_permissions`, `admin_logs`, `admin_sessions`, `unauthorized_login_attempts`, `bot_attack_logs`
- **Config:** `notices`, `themes`, `settings`, `donations`, `donation_settings`, `compatibility_groups`
- **Joins:** `app_group_memberships`, `extension_group_memberships`, `contributors`, `rate_limits`

### D1 query caching and freshness

- `worker/lib/public-cache.ts` caches explicitly allow-listed public GETs in
  Cloudflare's Cache API **before** route handlers query D1. Public content,
  compatibility results, and detail SEO HTML have a 60-second edge TTL;
  sitemap has a 5-minute TTL and Cloudflare analytics stats have a 1-hour TTL.
- Cache keys keep meaningful filters/pagination and ignore tracking parameters.
  `X-Cache: HIT` means the handler executed no D1 queries. Cache entries are
  per Cloudflare location, not globally shared. Concurrent cold/expired misses
  coalesce within one Worker isolate (`X-Cache: COALESCED`). Independent isolates
  can still miss concurrently. No second response-cache store was added.
- Authenticated public requests bypass edge caching. Admin routes, personalized
  likes, donations, writes, failures, and blog detail API reads are excluded. Blog detail
  reads increment views using one atomic `UPDATE RETURNING` statement. The browser
  loads shared `/api/likes/counts` separately from private `/api/likes/mine`.
- Successful admin writes invalidate recently observed public keys in the serving
  isolate/location. A generation check prevents an older in-flight response from
  refilling the cache after that write. This is **not a global purge**: other
  locations/isolates retain their bounded TTL (normally 60 seconds).
- Browser content caches use the `miyomi-data:` prefix, share in-flight requests,
  and invalidate on successful admin writes (including notifications to other tabs).
  App/extension detail data expires after 60 seconds with visible-page refresh
  checks; list hooks retain their configured TTL. Expired data refreshes on focus.
  Old in-flight browser responses cannot overwrite post-edit data. A refetch can
  still encounter an edge entry at another location until its TTL expires.
- Stale-while-revalidate is intentionally not enabled: extending stale visibility
  would conflict with moderation/notice freshness without global invalidation.
- Rate limiting uses one conditional atomic upsert per attempt. Admin 2FA checks
  reuse the admin record loaded in the same request (no cross-request auth cache).
- Migration `0003_lying_bromley.sql` adds a covering fingerprint/item index for
  likes-registry hydration. Apply it with `npm run d1:migrate:remote` during release.
- Run `npm run verify:query-cache` for isolated query-count/cache/SQL-plan checks
  and browser hook regression tests; neither test suite touches production data.
- `node scripts/audit-d1-usage.mjs <start-ISO> <end-ISO>` retrieves read-only
  Cloudflare analytics using `CLOUDFLARE_API_TOKEN` or the Windows Wrangler login.

### Preparing the D1 data import

After exporting the restored Postgres backup as headerless CSVs, run:

```bash
node scripts/migrate-supabase-to-d1.mjs
# Optional explicit paths (including paths with spaces):
node scripts/migrate-supabase-to-d1.mjs --export-dir "path/to/csv" --out-dir "path/to/sql"
```

The default input is `.wrangler/export/`, resolved relative to the repository,
and the default output is its `sql/` subdirectory. All 27 table CSVs and
`auth_users.csv` must exist; export empty tables as empty files. The script only
generates SQL and a row-count `manifest.json`; it does not apply changes to D1.
It validates inputs before replacing output and rebuilds empty-table SQL to
prevent stale data from leaking into `ALL.sql`.

Use `npm run test:import` to verify the importer against disposable fixtures.
`scripts/restore-db.mjs` is the legacy Supabase restore tool, not a D1 importer.

---

## 📨 Submission Flow

1. User submits via `/contribute` (Basic/Advanced) or `/submit-guide`.
2. Turnstile token is verified server-side (`POST /api/submissions`).
3. Row lands in `submissions` with status `pending`.
4. Admin reviews in `/admin` (edit if needed) and approves or rejects.
5. On approval the server writes the content row, syncs compatibility groups, and
   records the contributor.

---

## ⚠️ Known gotchas

- **workerd/D1**: bound `LIKE`/`GLOB` patterns must be ≤ ~50 chars — user search
  input is clamped to 48 (`worker/routes/admin/content-crud.ts` `searchCond`).
- **One `wrangler dev` at a time** — two instances sharing the local D1 file
  cause `SQLITE_BUSY` (and don't mix `wrangler d1 execute --local` with a
  crashing dev session). If it persists after closing the terminal, an orphaned
  `wrangler` **node** process is still running and respawning `workerd` (sometimes
  on port 8788) — stop that node process, not just `workerd`.
- **API adapter contract**: `src/services/api/http.ts` snake_cases top-level row
  keys (recursing into `items` arrays) but leaves nested objects untouched — so
  Worker joins must emit snake_case keys *inside* nested objects. Aggregate DTOs
  that keep camelCase (dashboard, likes stats, auth) opt out with
  `{ preserveKeys: true }`.
- **React types**: keep `@types/react` / `@types/react-dom` aligned with the
  React 18 runtime; don't change runtime behavior just to satisfy types.
- **Turnstile fails closed**: without `TURNSTILE_SECRET_KEY` the check is skipped
  **only on localhost** (`wrangler dev`). Anywhere else — production and preview
  deployments (which don't inherit secrets) — a missing secret rejects logins and
  public submissions. The widget is skipped with `VITE_DISABLE_TURNSTILE=true`.
- **Keep in sync (asset routing & headers)**:
  - `wrangler.toml` → `[assets] run_worker_first` must list every route in
    `worker/routes/pages/seo.ts` (`seoRouter`); other paths are served by the
    assets layer without running the Worker (SPA routes get `index.html`).
  - The CSP string in `public/_headers` must equal `CONTENT_SECURITY_POLICY` in
    `worker/lib/security.ts` (`npm run verify:security` checks this).
  - No inline `<script>` in `index.html` — the CSP forbids it (the theme
    bootstrap lives in `public/theme-init.js`).
- **Frontend code splitting**: every page except `HomePage` is a lazy chunk
  (`src/lib/lazyPage.ts`); the admin area is one chunk (`src/AdminApp.tsx`) with
  per-page chunks inside. Add new pages the same way — a static import of a page
  pulls it (and its dependencies) into the main bundle.
- **HTML sanitizing** goes through `src/lib/sanitize.ts` (one DOMPurify instance
  with the iframe allow-list). Don't call `DOMPurify.sanitize` directly in pages.
- **Admin session hint**: public pages only probe `/admin/auth/me` when the
  `miyomi-admin-session` localStorage hint is set (written on login, cleared on
  logout / 401); `/admin` pages always check.
- **OG images**: plain `npm run build` empties `dist/og` — it is restored from
  `.og-cache/` automatically. Workers Builds regenerates these from the public catalogue and rating summaries on `npm run build`. Use `npm run build:release` to regenerate locally.
  On a missing app, extension or guide PNG, the Worker checks publication status and draws a card using `dist/og/card-sprites.bin` from that same build. Only the current D1 rating can be drawn. The generated PNG is cached for five minutes. Keep the sprite sheet with the static images when deploying.
- **Rate limiter fails open** (the per-admin 2FA failure lock fails closed);
  some write paths use casts rather than full runtime validation.
- **Rejection notes**: `submissions` stores `admin_notes` (plural);
  `public_edit_suggestions` and `reports` use `admin_note` (singular).
- **Admin email casing**: emails are normalized to lowercase at write time;
  login matches case-insensitively (`lower(email) = <input>` in SQL, not Drizzle
  `eq`) because rows migrated from Supabase can hold mixed-case emails — a
  mixed-case row makes a lowercase login input fail to match otherwise. Never
  switch the login lookup back to plain `eq` or add a raw `=` email WHERE.

## 🔒 Security Notes

- Never expose `SESSION_SECRET` or other server secrets to the client bundle.
- Admin routes require a valid session (cookie or `Authorization: Bearer`).
- **Two-factor authentication (TOTP) is mandatory and one-way.** Password-first
  staged login: enrolled accounts always need the authenticator code (`/admin/auth/
  login` + `/admin/auth/login/complete`). Accounts without 2FA log in but are
  redirected to Settings, where a router-wide gate blocks every other admin API
  section until enrolment finishes. Once enabled it **cannot be disabled** —
  only reset (re-enrol) from Settings → Two-Factor Authentication with a password
  confirm. Secrets are stored AES-GCM-encrypted with an HKDF key derived from
  `SESSION_SECRET` (`v2.` prefix; legacy values still decrypt). Used codes can't be
  replayed (`admins.totp_last_step`) and 5 wrong codes lock 2FA for 15 minutes.
- **Session revocation**: tokens carry `admins.session_version`; password change /
  reset, 2FA re-enrolment, deactivation and `POST /admin/auth/logout-all` bump it,
  invalidating every other session. Pending-2FA/enrolment tickets are never
  accepted as sessions.
- Admin writes require a same-origin request (CSRF guard, `worker/lib/security.ts`);
  admin CORS only allows the site itself, `SITE_URL` and `ALLOWED_ORIGINS`.
- Public submissions/edit suggestions are stripped of privileged fields (counters,
  slug, status, SEO, unknown metadata) and link fields reject `javascript:`/`data:`
  schemes (`worker/lib/sanitize.ts`).
  Lost-authenticator recovery = CLI password reset (`admin:reset-password` +
  `admin:create`), which also clears the stored 2FA secret.
- Turnstile protects public write endpoints; keep it enabled in production.
- IP addresses are stored as SHA-256 hashes, not raw values.
- `.env`, `.dev.vars`, and `*.backup` must never be committed.

---

Miyomi is built by our team and shaped by community feedback. Keep changes clean,
readable, and maintainable. ❤️

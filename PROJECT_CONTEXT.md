# Miyomi project context

## Project scope

[Miyomi](https://miyomi.app/) is an independent community directory for discovering manga, anime, and light novel apps, extensions, and guides. It does not host reading or streaming content. A third-party listing does not establish affiliation. Preserve the existing identity and public URLs unless a change is explicitly scoped.

## Confirmed baseline

Public areas include Software, Extensions, Guides, Blog, FAQ, About, Contribute, Privacy Policy, and Donate. The audit on 2026-12-03 verified 15 public FAQ entries and 24 published guides; three guide drafts were preserved. [Source revision c53720c](https://github.com/miyomiorg/Miyomi/commit/c53720c21875394b91cf12632ea27dbc899d1be8) matched the public footer label at audit time.

React, TypeScript, Vite, and React Router provide the client. A Hono Cloudflare Worker serves assets, API routes, and SEO pages; storage is Cloudflare D1 via Drizzle. Use the repository’s npm lockfile. [README](README.md) covers overview, [DEVELOPERS](DEVELOPERS.md) covers setup and release, and [CHANGELOG](CHANGELOG.md) covers code history. Legacy Supabase and Pages Functions are historical; the code is now configured for Workers. Check actual deployment state before making operational decisions. Use isolated local or test D1 for writes, not the production-backed preview.

## Proposed follow-ups

1. Align the sitemap and canonical metadata with the actual Contribute and Privacy Policy routes. Verify legacy route handling and meaningful error statuses.
2. Replace or remove the [Keiyoushi listing](https://miyomi.app/extensions/keiyoushi) link to the unavailable alternative repository guide.
3. Update the Worker smoke harness for the current 404 behavior and refresh the authentication summary in DEVELOPERS to match the documented TOTP requirement. Follow with a focused mobile and keyboard pass.

## Verification and maintenance

At the baseline revision, install, standard build, both type checks, local migration/import/cron checks, and 40 cache/UI tests passed. One existing Worker smoke check failed; an independent in-memory Worker check verified known listing and unknown listing behavior. No remote migration, payment, or deploy was performed. Record dated decisions and verified changes in the applicable repo document; avoid duplicating developer setup and never add secrets or private donor details.

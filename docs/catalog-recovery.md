# Catalog history and recovery

## Review a change

Admins can search Change History by current or previous label, editor name or ID, action and UTC day. Review shows the values before the change, after it and now. Use **All changes in this save** for related compatibility and membership changes. One request may have multiple D1 batches. Each changed row and its history entry commit or roll back together. Earlier completed batches remain recorded if a later step fails.

Only a super admin can restore. Select just the fields to recover, compare the proposed values and confirm. A concurrent save invalidates the preview. A taken slug causes a conflict. Recover a deleted group before its individual membership records. A listing removed by Delete keeps its ID, slug, group links, votes and discussion. Recover it by restoring status on the deletion event. Older deletions that predate installation cannot be reconstructed.

For suspected account misuse, deactivate the account in Admins first. This invalidates existing sessions even after reactivation. The dashboard groups activity per editor over 15 minutes, flagging 10 saves, 3 removal requests or a changed distribution link. Alerts are prompts for review. Check the actor ID when display names are similar.

Stored screenshots use existing unique R2 keys. Keep those and article uploads indefinitely. Logo archives cover previously published, reachable raster logos on allowed hosts up to 1 MiB. For other sources the review shows URL only. An external host can change or remove an image before it can be copied. Never purge the archive prefix or grant bucket access to catalog moderators.

## Release

1. Verify the shared binding, database schema and deployed source revision. Obtain a current D1 bookmark and verify the independent backup policy. Pause catalog writes for rollout. Never use a production-bound branch preview for write tests.
2. Run the app and Worker type checks, Vitest, `node scripts/verify-security.ts`, `node scripts/verify-catalog-d1.ts`, cron checks, release build and dry run. The isolated D1 test loads the numbered SQL files and the generated triggers, then exercises the Worker with disposable bindings.
3. Apply only the pending additive 0012 migration to the intended database. Generate its companion triggers using `node scripts/catalog-migration.ts` and save stdout as UTF-8 SQL. Install the triggers as a unit before releasing the Worker. A normal Drizzle schema migration alone does not install them. Verify 33 catalog triggers plus history_keep and history_lock and an empty catalog_context table. Check all original row counts and foreign keys. A future table rebuild requires reinstalling affected triggers.
4. Deploy the matching Worker and frontend. Verify public details and previews, then the authenticated history screen read-only. If release fails, keep catalog writes paused and fix forward. Never drop history or restore the whole database to undo one change. Old clients cannot directly bypass the triggers.
5. History starts at activation. Cached public data in other locations can remain until expiration. External social clients control their own caches.

## Backup boundaries

Cloudflare D1 Time Travel covers D1 only. Keep independent encrypted, dated D1 exports and a matching versioned R2 mirror in a location unavailable to moderators. Verify file manifests and regularly rehearse imports into a disconnected database and bucket. Exports contain sensitive data. Keep them outside Git and never attach them to issues. Whole-database recovery needs separate authorization and a plan for later writes.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.ts';
import { createDb } from '../worker/lib/db.ts';
import { verifiedUpdate } from '../worker/lib/extension-updates.ts';
import type { Bindings } from '../worker/env';

// Run the registered default handler against an isolated SQLite database.
// The D1 shim executes the real Drizzle SQL; no migrated local data is touched.
const sqlite = new DatabaseSync(':memory:');
try {
  const migrations = new URL('../worker/db/drizzle/', import.meta.url);
  for (const name of readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  for (const [id, hours] of [['expired', 49], ['recent', 47]] as const) {
    sqlite.prepare('INSERT INTO rate_limits (id, ip_address, endpoint, created_at) VALUES (?, ?, ?, ?)')
      .run(id, id, '/fixture', ago(hours));
  }
  for (const [id, status, hours] of [
    ['old-rejected', 'rejected', 31 * 24],
    ['recent-rejected', 'rejected', 29 * 24],
    ['old-pending', 'pending', 31 * 24],
    ['old-approved', 'approved', 31 * 24],
  ] as const) {
    sqlite.prepare("INSERT INTO submissions (id, submission_type, status, submitted_data, created_at) VALUES (?, 'app', ?, '{}', ?)")
      .run(id, status, ago(hours));
    sqlite.prepare("INSERT INTO public_edit_suggestions (id, target_type, target_id, status, submitted_data, original_data_snapshot, created_at) VALUES (?, 'app', 'fixture', ?, '{}', '{}', ?)")
      .run(id, status, ago(hours));
  }
  sqlite.exec(`INSERT INTO comment_readers (id, identity) VALUES ('reader','fixture')`);
  for (const [key, expires] of [['old', Date.now() - 60000], ['valid', Date.now() + 60000]] as const) {
    sqlite.prepare('INSERT INTO comment_sessions (digest,reader,provider,expires) VALUES (?,?,?,?)')
      .run(key, 'reader', 'google', expires);
  }
  const env = {
    DB: {
      prepare(sql: string) {
        return {
          bind(...params: Array<string | number | null>) {
            return {
              run: async () => ({ success: true, meta: sqlite.prepare(sql).run(...params) }),
              raw: async () => sqlite.prepare(sql).all(...params).map(row => Object.values(row)),
            };
          },
        };
      },
    },
  } as unknown as Bindings;

  await worker.scheduled({} as ScheduledEvent, env);
  assert.deepEqual(sqlite.prepare('SELECT digest FROM comment_sessions').all().map(r => r.digest), ['valid']);
  const ids = (table: string) => sqlite.prepare(`SELECT id FROM ${table} ORDER BY id`).all().map(row => row.id);
  assert.deepEqual(ids('rate_limits'), ['recent']);
  for (const table of ['submissions', 'public_edit_suggestions']) {
    assert.deepEqual(ids(table), ['old-approved', 'old-pending', 'recent-rejected']);
  }
  console.log('PASS: default scheduled handler expires only old rate limits and old rejected records');

  const insert = sqlite.prepare('INSERT INTO extensions (id, name, status, metadata, repo_url, manual_url) VALUES (?, ?, ?, ?, ?, ?)');
  const feed = 'https://raw.githubusercontent.com/test/catalogue/repo/index.min.json';
  for (const id of ['one', 'two']) insert.run(id, id, 'approved', null, 'https://github.com/test/source', feed);
  insert.run('plugin', 'Plugin', 'approved', null, 'https://github.com/test/plugin', null);
  insert.run('pending', 'Draft', 'pending', null, 'https://github.com/test/hidden', null);
  insert.run('legacy', 'Old', 'approved', '{"dev_status":"discontinued"}', 'https://github.com/test/old', null);
  insert.run('manual', 'Manual', 'approved', '{"update_mode":"manual"}', 'https://github.com/test/manual', feed);
  const originalFetch = globalThis.fetch;
  const cron = () => worker.scheduled({ cron: '7,37 * * * *' } as ScheduledEvent, env);
  const date = '2025-03-10T01:20:00Z';
  const query = '/commits?sha=repo&path=index.min.json&per_page=1';
  const commit = 'https://github.com/test/catalogue/commit/' + 'a'.repeat(40);
  const tag = 'https://github.com/test/plugin/releases/tag/v1';
  const history = () => sqlite.prepare('SELECT published_at, reference FROM extension_updates ORDER BY reference').all()
    .map(row => [row.published_at, row.reference]);
  try {
    const visited: string[] = [];
    globalThis.fetch = async input => {
      const url = String(input);
      visited.push(url);
      if (url === 'https://api.github.com/repos/test/catalogue' + query)
        return Response.redirect('https://api.github.com/repositories/123/commits', 301);
      if (url === 'https://api.github.com/repositories/123' + query)
        return Response.json([{ commit: { committer: { date } }, html_url: commit }]);
      return Response.json({ published_at: date, html_url: tag });
    };
    await cron();
    await cron();
    assert.deepEqual(visited.sort(), [
      'https://api.github.com/repos/test/catalogue' + query,
      'https://api.github.com/repos/test/plugin/releases/latest',
      'https://api.github.com/repositories/123' + query,
    ].sort());
    assert.deepEqual(history(), [[date, commit], [date, tag]]);
    sqlite.exec('UPDATE extension_updates SET attempted_at=attempted_at-1860000, checked_at=checked_at-1860000');
    let requests = 0;
    globalThis.fetch = async () => { requests++; return new Response(null, { status: 429 }); };
    await cron();
    assert.equal(requests, 1);
    assert.deepEqual(history(), [[date, commit], [date, tag]]);
    const db = createDb(env.DB);
    const row = { manualUrl: feed, metadata: null, repoUrl: null, autoUrl: null };
    assert.equal((await verifiedUpdate(db, row))?.url, commit);
    assert.equal(await verifiedUpdate(db, { ...row, manualUrl: feed.replace('index.min.json', 'index.pb') }), null);
    assert.equal(await verifiedUpdate(db, { ...row, metadata: { update_mode: 'manual' } }), null);
    sqlite.exec('UPDATE extension_updates SET checked_at=checked_at-691200000');
    assert.equal(await verifiedUpdate(db, row), null);
    assert.deepEqual(ids('rate_limits'), ['recent']);
    console.log('PASS: scheduled catalogue path, transfer, release, deduplication, visibility, quota and retention');
    const cached = new Map<string, Response>();
    const origin = 'https://directory.test';
    const cache = {
      match: async (key: Request) => cached.get(key.url)?.clone(),
      put: async (key: Request, value: Response) => { cached.set(key.url, value.clone()); },
    };
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
    try {
      const calls: string[] = [];
      globalThis.fetch = async (input, options) => {
        const url = String(input);
        calls.push(url);
        assert.equal(options?.redirect, 'manual');
        if (url === 'https://api.github.com/repos/test/catalogue' + query)
          return Response.redirect('https://api.github.com/repositories/123/commits', 301);
        if (url === 'https://api.github.com/repositories/123' + query)
          return Response.json([{ commit: { committer: { date } }, html_url: commit }]);
        if (url.endsWith('/test/plugin/releases/latest'))
          return Response.json({ published_at: date, html_url: tag });
        return new Response(null, { status: 429 });
      };
      sqlite.exec("UPDATE extension_updates SET attempted_at=" + Date.now());
      assert.equal(await verifiedUpdate(db, row, origin), null, 'skip a recent scheduled attempt');
      assert.equal(calls.length, 0);
      sqlite.exec('DELETE FROM extension_updates');
      assert.equal((await verifiedUpdate(db, row, origin))?.url, commit, 'empty history');
      assert.equal(calls.length, 2);
      cached.clear();
      calls.length = 0;
      // Reproduce a deployment still on 0009 in this disposable database.
      sqlite.exec('DROP TABLE extension_updates');
      await cron();
      assert.equal(calls.length, 0);
      const first = await verifiedUpdate(db, row, origin);
      assert.equal(first?.url, commit);
      assert.equal(first?.kind, 'catalogue');
      assert.equal(first?.date, date);
      assert.deepEqual(await verifiedUpdate(db, row, origin), first);
      assert.equal(calls.length, 2, 'same catalogue uses edge cache after a transfer');
      assert.equal([...cached.values()][0].headers.get('Cache-Control'), 'public, max-age=3600');
      for (const metadata of [{ update_mode: 'manual' }, { dev_status: 'discontinued' }]) {
        assert.equal(await verifiedUpdate(db, { ...row, metadata }, origin), null);
      }
      assert.equal(await verifiedUpdate(db, { ...row, manualUrl: 'https://example.com/index.json' }, origin), null);
      assert.equal(calls.length, 2);
      const different = { ...row, manualUrl: feed.replace('index.min.json', 'index.pb') };
      assert.equal(await verifiedUpdate(db, different, origin), null);
      assert.equal(await verifiedUpdate(db, different, origin), null);
      assert.equal(calls.length, 3, 'back off after a quota error');
      assert.equal([...cached.values()][1].headers.get('Cache-Control'), 'public, max-age=900');
      const plugin = { ...row, manualUrl: null, repoUrl: 'https://github.com/test/plugin' };
      assert.equal((await verifiedUpdate(db, plugin, origin))?.url, tag);
      assert.equal(calls.length, 4);
      globalThis.fetch = async () => Response.redirect('https://example.com/repositories/1/commits', 301);
      assert.equal(await verifiedUpdate(db, { ...plugin, metadata: { update_mode: 'activity' } }, origin), null);
      assert.equal(sqlite.prepare("SELECT count(*) AS n FROM extensions WHERE last_updated IS NOT NULL").get()?.n, 0);
      console.log('PASS: pending migration, cached catalogue, release, source changes, quota, manual dates and unsafe redirects');
    } finally {
      Reflect.deleteProperty(globalThis, 'caches');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
} finally {
  sqlite.close();
}

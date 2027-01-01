import { catalogMigration } from './catalog-migration.ts';
import { verifyRecovery } from './verify-recovery.ts';
import assert from 'node:assert/strict';
import { verifyDiscussion } from './verify-discussion.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { app } from '../worker/index.ts';
import { signSession, decryptTotpSecret, encryptTotpSecret } from '../worker/lib/auth.ts';
import { CONTENT_SECURITY_POLICY } from '../worker/lib/security.ts';
import { safeLink, stripSubmitterPrivileged } from '../worker/lib/sanitize.ts';
import type { Bindings } from '../worker/env';

/**
 * Security + regression checks (audit 2026-10-29, phases 2–3) against the
 * real Worker app and disposable SQLite. No local D1 data is touched.
 *
 *   node scripts/verify-security.ts
 */
const sqlite = new DatabaseSync(':memory:');
Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: {
  async match() { return undefined; }, async put() {}, async delete() { return true; },
} } });
const env = {
  SITE_URL: 'https://miyomi.test', SESSION_SECRET: 'test-only-session-secret',
  ASSETS: { fetch: async () => new Response('<html><head><!--SEO_START--><!--SEO_END--></head></html>', { headers: { 'Content-Type': 'text/html' } }) },
  DB: {
    prepare(sql: string) { return { bind(...params: Array<string | number | null>) { return {
      async raw() { return sqlite.prepare(sql).all(...params).map(row => Object.values(row as object)); },
      async all() { return { results: sqlite.prepare(sql).all(...params), meta: sqlite.prepare('SELECT changes() AS changes').get() }; },
      async run() { return { success: true, meta: sqlite.prepare(sql).run(...params) }; },
    }; } }; },
    async batch(statements: Array<{ all(): Promise<{ results: unknown[] }> }>) {
      sqlite.exec('BEGIN');
      try { const out = []; for (const s of statements) out.push(await s.all()); sqlite.exec('COMMIT'); return out; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  },
} as unknown as Bindings;

const request = (path: string, init?: RequestInit) =>
  app.request(`https://miyomi.test${path}`, init, env, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);

let passed = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
};

try {
  const migrations = new URL('../worker/db/drizzle/', import.meta.url);
  for (const file of readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  sqlite.exec(`
    INSERT INTO apps (id, name, slug, status, updated_at) VALUES ('app-1', 'App', 'app', 'approved', 'not-a-date');
    INSERT INTO extensions (id, name, slug, status) VALUES ('ext-1', 'Ext', 'ext', 'approved');
    INSERT INTO guides (id, title, slug, status, category, content_format) VALUES
      ('g-pub', 'Public', 'public-guide', 'published', 'setup', 'markdown'),
      ('g-pend', 'Pending', 'pending-guide', 'pending', 'setup', 'markdown'),
      ('g-arch', 'Archived', 'archived-guide', 'archived', 'setup', 'markdown');
    INSERT INTO compatibility_groups (id, name) VALUES ('grp', 'Group');
    INSERT INTO app_group_memberships (app_id, group_id) VALUES ('app-1', 'grp');
    INSERT INTO admins (id, email, totp_secret) VALUES ('admin', 'admin@example.test', 'enrolled');
    INSERT INTO user_roles (id, user_id, role) VALUES ('r1', 'admin', 'super_admin');
    INSERT INTO admins (id, email, totp_secret) VALUES ('adm2', 'admin2@example.test', 'enrolled');
    INSERT INTO user_roles (id, user_id, role) VALUES ('r2', 'adm2', 'admin');
  `);
  const token = await signSession({ sub: 'admin' }, env.SESSION_SECRET, 600);
  const cookie = `miyomi_session=${token}`;
  const json = { 'Content-Type': 'application/json' };

  await check('discussion OAuth, permissions, replies, moderation and spam checks', () => verifyDiscussion(env, cookie));

  await check('comment moderation requires 2FA and separates read, reject and block permissions', async () => {
    const path = '/api/admin/comments';
    const headers = { Cookie: cookie, ...json };
    const post = sqlite.prepare("SELECT id, edited_at FROM comments WHERE topic = 'Reply'").get()!;
    const change = (action: string, edited = post.edited_at) => request(path + '/' + post.id, {
      method: 'POST', headers, body: JSON.stringify({ action, status: 'published', edited }),
    });
    sqlite.exec("UPDATE admins SET totp_secret = NULL WHERE id='admin'");
    assert.equal((await request(path, { headers })).status, 403);
    sqlite.exec(`
      UPDATE admins SET totp_secret='enrolled' WHERE id='admin';
      UPDATE user_roles SET role='moderator' WHERE user_id='admin';
      INSERT INTO moderator_permissions(id, user_id, resource, can_read, can_write)
      VALUES ('mod-comment-test', 'admin', 'reports', 1, 0);
    `);
    assert.equal((await request(path, { headers })).status, 200);
    assert.equal((await change('reject')).status, 403);
    sqlite.exec(`
      UPDATE moderator_permissions SET can_write=1,can_delete=1 WHERE id='mod-comment-test';
      INSERT INTO moderator_permissions(id,user_id,resource,can_read,can_write,can_delete)
      VALUES ('mod-explicit','admin','comments',0,0,0);
    `);
    assert.equal((await request(path, { headers })).status, 403);
    assert.equal((await change('approve')).status, 403);
    sqlite.exec("UPDATE moderator_permissions SET can_read=1,can_delete=1 WHERE id='mod-explicit'");
    assert.equal((await request(path, { headers })).status, 200);
    assert.equal((await change('reject')).status, 403);
    assert.equal((await change('delete', null)).status, 409);
    sqlite.exec("UPDATE moderator_permissions SET can_write=1,can_delete=0 WHERE id='mod-explicit'");
    assert.equal((await change('reject', null)).status, 409);
    assert.equal((await change('reject')).status, 200);
    assert.equal((await change('delete')).status, 403);
    assert.equal((await change('ban')).status, 403);
    sqlite.exec(`
      UPDATE user_roles SET role='super_admin' WHERE user_id='admin';
      DELETE FROM moderator_permissions WHERE id IN ('mod-comment-test','mod-explicit');
    `);
  });

  await check('moderator permissions round-trip and default to denied independently', async () => {
    const headers = { Cookie: cookie, ...json };
    sqlite.exec("UPDATE user_roles SET role='moderator' WHERE user_id='adm2'");
    const save = (permissions: object[]) => request('/api/admin/users/adm2/permissions', {
      method: 'PUT', headers, body: JSON.stringify({ permissions }),
    });
    const reports = { resource: 'reports', can_read: true, can_write: true, can_delete: true };
    assert.equal((await save([reports])).status, 200);
    const read = () => sqlite.prepare("SELECT can_read,can_write,can_delete FROM moderator_permissions WHERE user_id='adm2' AND resource='comments'").get()!;
    assert.deepEqual(Object.values(read()), [0,0,0]);
    assert.equal((await save([{ resource: 'comments', can_read: true, can_delete: true }])).status, 200);
    assert.equal((await save([reports, reports])).status, 400);
    assert.deepEqual(Object.values(read()), [1,0,1]);
    sqlite.exec("DELETE FROM moderator_permissions WHERE user_id='adm2'; UPDATE user_roles SET role='admin' WHERE user_id='adm2'");
  });

  await check('admin ratings require sign-in and expose only published aggregate counts', async () => {
    const url = '/api/admin/ratings?type=app';
    assert.equal((await request(url)).status, 401);
    const headers = { Cookie: cookie };
    assert.equal((await request('/api/admin/ratings?type=other', { headers })).status, 400);
    try {
      sqlite.exec("INSERT INTO apps(id,name,slug,status) VALUES ('hidden','Hidden','hidden','pending')");
      sqlite.exec("INSERT INTO ratings(item_type,item_id,voter_id,score) VALUES ('app','app-1','one',2),('app','app-1','two',5),('app','hidden','three',3)");
      const res = await request(url, { headers });
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json<any>()).data, [{ id: 'app-1', slug: 'app', name: 'App', counts: [0, 1, 0, 0, 1] }]);
      const ext = await request('/api/admin/ratings?type=extension', { headers });
      assert.deepEqual((await ext.json<any>()).data[0].counts, [0, 0, 0, 0, 0]);
    } finally {
      sqlite.exec("DELETE FROM ratings WHERE voter_id IN ('one','two','three'); DELETE FROM apps WHERE id = 'hidden'");
    }
  });

  await check('public theme API exposes only the selected theme and hides preview metadata', async () => {
    sqlite.exec(`
      INSERT INTO themes (id, name, slug, is_active, is_seasonal, active_from, active_to, preview_image, assets)
      VALUES ('unreleased', 'A Draft', 'draft', 0, 0, NULL, NULL, 'draft-preview', '{"logo":"draft-logo"}'),
             ('seasonal', 'B Seasonal', 'seasonal', 0, 1, '2025-11-15', '2026-02-28', 'seasonal-preview', NULL),
             ('live', 'C Live', 'live', 1, 0, NULL, NULL, 'live-preview', '{"logo":"live-logo","previewImage":"nested-preview"}');
    `);
    const fetchThemes = async () => {
      const res = await request('/api/themes');
      assert.equal(res.status, 200);
      assert.match(res.headers.get('cache-control') ?? '', /no-store/);
      return (await res.json() as { data: Array<Record<string, unknown>> }).data;
    };
    const publicThemes = await fetchThemes();
    assert.deepEqual(publicThemes.map(theme => theme.id), ['live']);
    assert.deepEqual(publicThemes[0].assets, { logo: 'live-logo' });
    assert.equal(publicThemes[0].previewImage, undefined);
    assert.equal(publicThemes[0].activeFrom, undefined);
    assert.equal((await request('/api/admin/themes')).status, 401);
    const admin = await request('/api/admin/themes', { headers: { Cookie: cookie } });
    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /draft-preview/);

    sqlite.exec("UPDATE themes SET is_active = 0 WHERE id = 'live'");
    const OriginalDate = Date;
    try {
      for (const [date, expected] of [['2026-01-02', ['seasonal']], ['2026-07-01', []]] as const) {
        globalThis.Date = class extends OriginalDate {
          constructor() { super(date + 'T12:00:00Z'); }
        } as DateConstructor;
        assert.deepEqual((await fetchThemes()).map(theme => theme.id), expected);
      }
    } finally {
      globalThis.Date = OriginalDate;
      sqlite.exec("DELETE FROM themes WHERE id IN ('unreleased', 'seasonal', 'live')");
    }
  });

  sqlite.exec(catalogMigration());
  function fixture(fn: () => void) {
    sqlite.exec("INSERT INTO catalog_context(slot,actor,request_id,operation,source) VALUES (1,'fixture','fixture','edit',NULL)");
    try { fn(); } finally { sqlite.exec('DELETE FROM catalog_context'); }
  }

  console.log('\n== Regressions from phase 2 ==');
  await check('saving a group with an UNCHANGED member list succeeds', async () => {
    const res = await request('/api/admin/groups/grp', {
      method: 'PUT', headers: { ...json, Cookie: cookie }, body: JSON.stringify({ appIds: ['app-1'], extensionIds: [] }),
    });
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal(sqlite.prepare("SELECT count(*) n FROM app_group_memberships WHERE group_id='grp'").get()?.n, 1);
  });
  await check('group save ignores unknown ids instead of failing on the FK', async () => {
    const res = await request('/api/admin/groups/grp', {
      method: 'PUT', headers: { ...json, Cookie: cookie }, body: JSON.stringify({ appIds: ['app-1', 'missing-app'] }),
    });
    assert.equal(res.status, 200);
  });
  await check('a malformed updated_at does not break /sitemap.xml', async () => {
    const res = await request('/sitemap.xml');
    assert.equal(res.status, 200);
    assert.match(await res.text(), /\/software\/app<\/loc>/);
  });
  await check('non-public guide statuses are hidden (list, detail, SEO)', async () => {
    const list = (await (await request('/api/guides')).json()).data as Array<{ slug: string }>;
    assert.deepEqual(list.map(g => g.slug), ['public-guide']);
    assert.equal((await request('/api/guides/pending-guide')).status, 404);
    assert.equal((await request('/api/guides/archived-guide')).status, 404);
    assert.equal((await request('/guides/pending-guide')).status, 404);
  });

  console.log('\n== Headers / CORS / CSRF / limits ==');
  await check('public HTTP pages upgrade to the same HTTPS path and query', async () => {
    for (const path of ['/', '/admin', '/admin/login', '/search?q=manga%20reader', '/api/counts']) {
      const res = await app.request('http://miyomi.test' + path, {}, env);
      assert.equal(res.status, 308);
      assert.equal(res.headers.get('Location'), env.SITE_URL + path);
    }
    const local = await app.request('http://localhost:8787/admin', {}, env);
    assert.equal(local.status, 200);
    assert.equal((await request('/admin')).status, 200);
  });
  await check('HTTP writes are refused without redirecting or replaying the body', async () => {
    const res = await app.request('http://miyomi.test/api/feedback', { method: 'POST' }, env);
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('Location'), null);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  });
  await check('write admission requires a working rate limiter', async () => {
    const unavailable = { ...env, DB: {
      prepare() { throw new Error('Disposable storage is offline'); },
    } as unknown as D1Database };
    for (const path of ['/api/admin/auth/login', '/api/feedback']) {
      const res = await app.request('https://miyomi.test' + path, { method: 'POST' }, unavailable);
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('Retry-After'), '60');
      assert.doesNotMatch(await res.text(), /Disposable storage/);
    }
  });
  await check('security headers on API responses', async () => {
    const res = await request('/api/apps');
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(res.headers.get('X-Frame-Options'), 'DENY');
    assert.match(res.headers.get('Strict-Transport-Security') ?? '', /max-age=31536000/);
  });
  await check('CSP on HTML pages, frame-ancestors none, no inline scripts allowed', async () => {
    const res = await request('/software/app');
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  });
  await check('public/_headers CSP matches worker/lib/security.ts', () => {
    const headersFile = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    const line = headersFile.split('\n').find(l => l.trim().startsWith('Content-Security-Policy:'));
    assert.equal(line?.trim().slice('Content-Security-Policy:'.length).trim(), CONTENT_SECURITY_POLICY);
  });
  await check('admin API CORS does not echo untrusted origins; public API stays open', async () => {
    const admin = await request('/api/admin/auth/me', { headers: { Origin: 'https://evil.test' } });
    assert.equal(admin.headers.get('Access-Control-Allow-Origin'), null);
    const pub = await request('/api/apps', { headers: { Origin: 'https://third-party.test' } });
    assert.equal(pub.headers.get('Access-Control-Allow-Origin'), 'https://third-party.test');
  });
  await check('cross-site admin write is blocked (CSRF), same-origin allowed', async () => {
    const body = JSON.stringify({ value: true });
    const evil = await request('/api/admin/settings/csrf_probe', {
      method: 'PUT', headers: { ...json, Cookie: cookie, Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site' }, body,
    });
    assert.equal(evil.status, 403);
    const formPost = await request('/api/admin/settings/csrf_probe', {
      method: 'PUT', headers: { 'Content-Type': 'text/plain', Cookie: cookie, Origin: 'https://evil.test' }, body,
    });
    assert.equal(formPost.status, 403, 'text/plain "simple request" CSRF must be blocked too');
    const same = await request('/api/admin/settings/csrf_probe', {
      method: 'PUT', headers: { ...json, Cookie: cookie, Origin: 'https://miyomi.test', 'Sec-Fetch-Site': 'same-origin' }, body,
    });
    assert.equal(same.status, 200);
  });
  await check('oversized public request bodies are rejected (413)', async () => {
    const res = await request('/api/feedback', {
      method: 'POST', headers: { ...json, 'Content-Length': String(300 * 1024) }, body: 'x'.repeat(300 * 1024),
    });
    assert.equal(res.status, 413);
  });
  await check('Turnstile fails closed when the secret is missing (non-local host)', async () => {
    const res = await request('/api/feedback', { method: 'POST', headers: json, body: JSON.stringify({ message: 'hi', token: 'fake' }) });
    assert.equal(res.status, 400);
    const login = await request('/api/admin/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'admin@example.test', password: 'x' }) });
    assert.equal(login.status, 400, 'login must demand the CAPTCHA when Turnstile is not configured');
  });
  await check('only super admins can delete audit log entries; deletions are logged', async () => {
    sqlite.exec("INSERT INTO admin_logs (id, action, resource_type) VALUES ('log-1', 'x', 'y')");
    const adminToken = await signSession({ sub: 'adm2' }, env.SESSION_SECRET, 600);
    const denied = await request('/api/admin/logs/log-1', { method: 'DELETE', headers: { Cookie: `miyomi_session=${adminToken}` } });
    assert.equal(denied.status, 403);
    const allowed = await request('/api/admin/logs/log-1', { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal(allowed.status, 200);
    assert.equal(sqlite.prepare("SELECT count(*) n FROM admin_logs WHERE action='logs.delete' AND resource_id='log-1'").get()?.n, 1);
  });

  console.log('\n== Content hygiene ==');
  await check('dangerous link schemes are rejected, legitimate forms kept', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'javascript&colon;alert(1)']) {
      assert.equal(safeLink(bad), null, bad);
    }
    for (const good of ['https://github.com/x/y', 'tachiyomi://add-repo?url=x', 'gh:owner/repo', 'github.com/org', '/software/kotatsu', 'paperback:']) {
      assert.equal(safeLink(good), good, good);
    }
  });
  await check('admin writes strip javascript: links', async () => {
    const res = await request('/api/admin/apps', {
      method: 'POST', headers: { ...json, Cookie: cookie },
      body: JSON.stringify({ name: 'Xss App', downloadUrl: 'javascript:alert(1)', websiteUrl: 'https://ok.test' }),
    });
    assert.equal(res.status, 201);
    const row = sqlite.prepare("SELECT download_url, website_url FROM apps WHERE name='Xss App'").get();
    assert.equal(row?.download_url, null);
    assert.equal(row?.website_url, 'https://ok.test');
  });
  await check('legacy project and fork links are filtered on list and detail reads without changing stored data', async () => {
    const invalid = 'data:text/plain,bad';
    const valid = 'https://example.org/project';
    const links = JSON.stringify([invalid, valid]);
    fixture(() => sqlite.prepare("UPDATE apps SET upstream_url=?, social_urls=? WHERE id='app-1'").run(invalid, links));
    fixture(() => sqlite.prepare("UPDATE extensions SET source_url=?, social_urls=? WHERE id='ext-1'").run(invalid, links));
    for (const [path, slug, field] of [['apps', 'app', 'upstreamUrl'], ['extensions', 'ext', 'sourceUrl']]) {
      const list = await request('/api/' + path);
      const detail = await request('/api/' + path + '/' + slug);
      assert.equal(list.status, 200);
      assert.equal(detail.status, 200);
      const item = (await list.json()).data.find((row: { slug: string }) => row.slug === slug);
      for (const row of [item, (await detail.json()).data]) {
        assert.equal(row[field], null);
        assert.deepEqual(row.socialUrls, [valid]);
      }
    }
    assert.equal(sqlite.prepare("SELECT upstream_url FROM apps WHERE id='app-1'").get()?.upstream_url, invalid);
    assert.equal(sqlite.prepare("SELECT source_url FROM extensions WHERE id='ext-1'").get()?.source_url, invalid);
  });
  await check('extension install links are normalized on save and on legacy reads', async () => {
    const good = { url: 'tachiyomi://add-repo?url=x', label: 'Install', type: 'auto' };
    const bad = { url: 'data:text/plain,bad', type: 'auto' };
    const res = await request('/api/admin/extensions', {
      method: 'POST', headers: { ...json, Cookie: cookie },
      body: JSON.stringify({
        name: 'Install Check', slug: 'install-check',
        metadata: { highlights: ['Reader'], install_urls: [null, bad, good], installUrls: [bad] },
      }),
    });
    assert.equal(res.status, 201);
    const row = sqlite.prepare("SELECT metadata FROM extensions WHERE slug='install-check'").get();
    const saved = JSON.parse(String(row?.metadata));
    assert.deepEqual(saved.install_urls, [good]);
    assert.equal(saved.installUrls, undefined);
    assert.deepEqual(saved.highlights, ['Reader']);
    fixture(() => sqlite.prepare("UPDATE extensions SET metadata=?, auto_url=? WHERE slug='install-check'")
      .run(JSON.stringify({ installUrls: [bad, good] }), bad.url));
    const read = await request('/api/extensions/install-check');
    const { data } = await read.json();
    assert.deepEqual(data.metadata.install_urls, [good]);
    assert.equal(data.metadata.installUrls, undefined);
    assert.equal(data.autoUrl, null);
  });
  await check('submitters cannot set counters, slug, status, SEO or arbitrary metadata', () => {
    const out = stripSubmitterPrivileged({
      name: 'A', likes_count: 9999, downloadCount: 5, slug: 'hijack', status: 'approved', seo_title: 'x',
      metadata: { install_urls: [{ url: 'https://x' }], replacement_id: 'unapproved',
        update_mode: 'catalogue', catalogue_url: 'https://example.org/index.json', evil: true },
    });
    assert.deepEqual(out, { name: 'A', metadata: { install_urls: [{ url: 'https://x' }] } });
  });
  await check('approving a stored submission re-strips privileged fields', async () => {
    sqlite.prepare("INSERT INTO submissions (id, submission_type, status, submitted_data) VALUES ('sub-1', 'app', 'pending', ?)")
      .run(JSON.stringify({ name: 'Old Sub', likes_count: 5000, slug: 'chosen-slug' }));
    const res = await request('/api/admin/submissions/sub-1/approve', { method: 'POST', headers: { ...json, Cookie: cookie }, body: '{}' });
    assert.equal(res.status, 200, await res.clone().text());
    const row = sqlite.prepare("SELECT slug, likes_count FROM apps WHERE name='Old Sub'").get();
    assert.equal(row?.likes_count, 0);
    assert.equal(row?.slug, 'old-sub');
  });
  await check('2FA secrets: new v2 (HKDF) encryption round-trips; legacy values still decrypt', async () => {
    const v2 = await encryptTotpSecret('JBSWY3DPEHPK3PXP', env.SESSION_SECRET!);
    assert.match(v2, /^v2\./);
    assert.equal(await decryptTotpSecret(v2, env.SESSION_SECRET!), 'JBSWY3DPEHPK3PXP');
    // Legacy v1 = AES-GCM keyed by SHA-256(secret), format <iv>.<ct>
    const keyBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SESSION_SECRET!)));
    const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('LEGACYSECRET')));
    const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url');
    assert.equal(await decryptTotpSecret(`${b64(iv)}.${b64(ct)}`, env.SESSION_SECRET!), 'LEGACYSECRET');
  });

  const ratingCookie = async (path: string) => {
    const res = await request(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control')!, /no-store/);
    const cookie = res.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    return cookie.split(';')[0];
  };
  const vote = (path: string, cookie: string, score: unknown, origin = env.SITE_URL!) => request(path, {
    method: 'POST', headers: { cookie, origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ score }),
  });
  for (const path of ['/api/ratings/app/app-1', '/api/ratings/extension/ext-1']) {
    await check('ratings enforce one editable vote and undo for ' + path, async () => {
      const cookie = await ratingCookie(path);
      const first = await vote(path, cookie, 5);
      assert.equal(first.status, 200);
      const next = await vote(path, cookie, 2);
      assert.deepEqual((await next.json() as any).data, { counts: [0, 1, 0, 0, 0], mine: 2 });
      const other = await request(path);
      assert.deepEqual((await other.json() as any).data, { counts: [0, 1, 0, 0, 0], mine: 0 });
      assert.deepEqual((await (await vote(path, cookie, 0)).json() as any).data, { counts: [0, 0, 0, 0, 0], mine: 0 });
    });
  }
  await check('the directory only exposes aggregate votes for approved extensions', async () => {
    fixture(() => sqlite.exec("INSERT INTO extensions (id, name, slug, status) VALUES ('ext-private', 'Private', 'private', 'pending')"));
    const insert = sqlite.prepare("INSERT INTO ratings(item_type, item_id, voter_id, score) VALUES (?, ?, ?, ?)");
    insert.run('extension', 'ext-private', 'test-a', 1);
    insert.run('app', 'ext-1', 'test-b', 1);
    insert.run('extension', 'ext-1', 'test-c', 4);
    insert.run('extension', 'ext-1', 'test-d', 5);
    const res = await request('/api/ratings/extensions');
    assert.equal(res.headers.get('Set-Cookie'), null);
    assert.deepEqual((await res.json()).data, [{ id: 'ext-1', average: 4.5, count: 2, counts: [0, 0, 0, 1, 1] }]);
  });
  await check('ratings reject invalid targets, scores, cross-origin and forged votes', async () => {
    const path = '/api/ratings/app/app-1';
    const cookie = await ratingCookie(path);
    assert.equal((await vote(path, cookie + 'x', 1)).status, 401);
    assert.equal((await vote(path, cookie, 1, 'https://other.test')).status, 403);
    assert.equal((await vote(path, cookie, 6)).status, 400);
    assert.equal((await vote(path, cookie, '4')).status, 400);
    assert.equal((await vote('/api/ratings/app/missing', cookie, 4)).status, 404);
    assert.equal((await request('/api/ratings/guide/g-pub')).status, 400);
  });
  await check('new-vote limit survives cookie rotation without hiding public results', async () => {
    fixture(() => sqlite.exec("INSERT INTO apps (id, name, status) VALUES ('limit-app', 'Limit', 'approved')"));
    const path = '/api/ratings/app/limit-app';
    for (let i = 0; i < 5; i++) assert.equal((await vote(path, await ratingCookie(path), 4)).status, 200);
    assert.equal((await vote(path, await ratingCookie(path), 1)).status, 429);
    const result = await request(path);
    assert.deepEqual((await result.json() as any).data.counts, [0, 0, 0, 5, 0]);
  });

  await check('protected catalog history, selective restore, deletion and revocation', () =>
    verifyRecovery(sqlite, request, cookie, env.SESSION_SECRET));

  console.log(`\nSECURITY SUITE: ${passed} passed`);
} finally {
  sqlite.close();
  Reflect.deleteProperty(globalThis, 'caches');
}

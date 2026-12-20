import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { createServer } from 'vite';
import { totpCode } from '../worker/lib/totp.ts';
import { contentPayload } from '../src/services/api/contentPayload.ts';
import { alternativeId } from '../src/utils/listingAlternative.ts';

// Exercise the real frontend adapter against local Worker/D1, with disposable rows.
const base = process.env.WORKER_URL || 'http://127.0.0.1:8787';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname), 'Use a local Worker');
// Resolve the same alias and nested imports as the browser client.
const vite = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { http } = await vite.ssrLoadModule('/src/services/api/http.ts').finally(() => vite.close());
const nativeFetch = globalThis.fetch;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'MiomiLocal123!';
const login = await nativeFetch(`${base}/api/admin/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: process.env.ADMIN_EMAIL || 'admin@miyomi.local', password: ADMIN_PASSWORD }),
});
assert.equal(login.status, 200, 'Local admin login (2FA circuit is covered by verify-2fa)');
let cookie = login.headers.get('set-cookie').split(';')[0];

// The admin section gate requires an enrolled authenticator — enrol now.
const enroll = await nativeFetch(`${base}/api/admin/auth/2fa/enroll`, {
  method: 'POST', headers: { 'content-type': 'application/json', cookie },
});
assert.equal(enroll.status, 200, '2FA enrolment start');
const enrollBody = await enroll.json();
const verify2fa = await nativeFetch(`${base}/api/admin/auth/2fa/enroll/verify`, {
  method: 'POST', headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify({
    enrollToken: enrollBody.data.enrollToken,
    code: await totpCode(enrollBody.data.setup.secret),
    currentPassword: ADMIN_PASSWORD,
  }),
});
assert.equal(verify2fa.status, 200, '2FA enrolment verify');
// Enrollment rotates the session cookie.
cookie = verify2fa.headers.get('set-cookie').split(';')[0];
globalThis.fetch = (url, init = {}) => nativeFetch(new URL(url, base), {
  ...init, headers: { ...init.headers, cookie },
});
const cleanup = [];
const suffix = crypto.randomUUID();
try {
  for (const kind of ['apps', 'extensions']) {
    const root = `/admin/${kind}`;
    const name = `Migration check ${kind} ${suffix}`;
    const payload = contentPayload({ name, slug: `check-${kind}-${suffix}`, status: 'pending', short_description: 'Original', compatible_with: [], metadata: { shortDescription: 'Keep casing', install_urls: [{ url: 'https://example.com/repo', type: 'copy' }] }, seo_title: 'Keep SEO' }, []);
    const { id } = await http.post(root, payload);
    cleanup.push(`${root}/${id}`);
    let row = await http.get(`${root}/${id}`);
    assert.equal(row.status, 'pending', `${kind}: create respects status`);
    assert.equal(row.short_description, 'Original');
    await http.put(`${root}/${id}`, { shortDescription: 'Updated', slug: `updated-${kind}-${suffix}` });
    row = await http.get(`${root}/${id}`);
    assert.equal(row.name, name, `${kind}: partial update preserves name`);
    assert.equal(row.seo_title, 'Keep SEO');
    assert.equal(row.metadata.shortDescription, 'Keep casing');
    assert.equal(row.short_description, 'Updated');
    assert.equal(row.slug, `updated-${kind}-${suffix}`);
    const page = await http.get(`${root}?search=${encodeURIComponent(name)}&limit=1`);
    assert.equal(page.items[0].short_description, 'Updated', 'Paginated rows adapted');
    const target = await http.post(root, { name: 'Replacement ' + suffix, slug: 'replacement-' + suffix, status: 'approved' });
    cleanup.push(root + '/' + target.id);
    const metadata = { ...row.metadata, dev_status: 'active', replacement_id: target.id };
    const path = root + '/' + id;
    const publicPath = '/' + kind + '/' + id;
    await http.put(path, { status: 'approved', metadata });
    assert.equal((await http.get(path)).metadata.replacement_id, target.id);
    const listing = await http.get(publicPath);
    assert.equal(listing.metadata.replacement_id, target.id);
    assert.equal(listing.metadata.install_urls[0].type, 'copy');
    assert.equal((await http.get('/' + kind + '/' + target.id)).id, target.id);
    for (const invalid of [id, crypto.randomUUID()]) {
      await assert.rejects(http.put(path, { metadata: { ...metadata, replacement_id: invalid } }), { status: 400 });
    }
    for (const status of ['suspended', 'active', 'discontinued', 'archived', 'active']) {
      const saved = (await http.get(path)).metadata;
      await http.put(path, { metadata: { ...saved, dev_status: status } });
      const reopened = await http.get(path);
      assert.equal(reopened.metadata.dev_status, status);
      assert.equal(reopened.metadata.replacement_id, target.id);
      const { metadata: visible } = await http.get(publicPath);
      assert.equal(alternativeId(visible.dev_status, id, visible.replacement_id),
        status === 'active' ? undefined : target.id, `${kind}: alternative visibility for ${status}`);
    }
    delete metadata.replacement_id;
    await http.put(path, { metadata });
    assert.equal((await http.get(path)).metadata.replacement_id, undefined);
    assert.equal((await http.get(publicPath)).metadata.replacement_id, undefined);
    console.log('PASS: ' + kind + ' set, reopen, reject invalid alternatives, reactivate and clear');
    if (kind === 'extensions') {
      metadata.dev_status = 'active';
      metadata.update_mode = 'catalogue';
      metadata.catalogue_url = 'https://github.com/test/catalogue/blob/repo/index.pb';
      await http.put(root + '/' + id, { metadata });
      const watched = await http.get('/extensions/' + id);
      assert.equal(watched.metadata.catalogue_url, 'https://raw.githubusercontent.com/test/catalogue/repo/index.pb');
      assert.equal(watched.verified_update, null);
      metadata.update_mode = 'manual';
      await http.put(root + '/' + id, { metadata, lastUpdated: '2025-11-15' });
      const manual = await http.get('/extensions/' + id);
      assert.equal(manual.metadata.catalogue_url, undefined);
      assert.equal(manual.last_updated, '2025-11-15');
      assert.equal(manual.verified_update, null);
      console.log('PASS: catalogue and manual tracking settings round-trip');

      // Use an anonymous local voter for the disposable target, separate from admin.
      const ratingUrl = base + '/api/ratings/extension/' + target.id;
      const read = await nativeFetch(ratingUrl);
      assert.equal(read.status, 200);
      const voter = read.headers.get('set-cookie').split(';')[0];
      const summary = async () => {
        const result = await nativeFetch(base + '/api/ratings/extensions');
        assert.equal(result.status, 200);
        return (await result.json()).data.find(item => item.id === target.id);
      };
      assert.equal(await summary(), undefined);
      for (const score of [5, 3, 0]) {
        const saved = await nativeFetch(ratingUrl, {
          method: 'POST', headers: { cookie: voter, origin: new URL(base).origin, 'content-type': 'application/json' },
          body: JSON.stringify({ score }),
        });
        assert.equal(saved.status, 200);
        const reload = await nativeFetch(ratingUrl, { headers: { cookie: voter } });
        assert.equal((await reload.json()).data.mine, score);
        assert.deepEqual(await summary(), score ? { id: target.id, average: score, count: 1, counts: [1, 2, 3, 4, 5].map(n => Number(n === score)) } : undefined);
      }
      console.log('PASS: anonymous vote, edit, reload, Undo, and fresh directory scores');
    }
    console.log(`PASS: ${kind} create, edit, metadata preservation, pagination`);
  }
  for (const kind of ['guides', 'blog']) {
    const root = `/admin/${kind}`;
    const { id } = await http.post(root, { title: `Check ${suffix}`, slug: `check-${kind}-${suffix}`, status: 'draft', content: '<p>First</p>', contentMode: 'html', contentFormat: 'html', isPinned: true, authorId: 'migration-test', seoTitle: 'SEO' });
    cleanup.push(`${root}/${id}`);
    let row = await http.get(`${root}/${id}`);
    assert.equal(row.seo_title, 'SEO');
    if (kind === 'blog') {
      assert.equal(row.is_pinned, true);
      assert.equal(row.author_id, 'migration-test');
    } else assert.equal(row.content_mode, 'html');
    await http.put(`${root}/${id}`, { content: '<p>Second</p>', isPinned: false, authorId: null });
    row = await http.get(`${root}/${id}`);
    assert.equal(row.content, '<p>Second</p>');
    if (kind === 'blog') { assert.equal(row.is_pinned, false); assert.equal(row.author_id, null); }
    console.log(`PASS: ${kind} create and edit fields`);
  }
  const { id } = await http.post('/admin/faqs', { question: `Check ${suffix}`, answer: '**Markdown**', contentFormat: 'markdown', orderIndex: 42 });
  cleanup.push(`/admin/faqs/${id}`);
  await http.put(`/admin/faqs/${id}`, { answer: '<p>HTML</p>', contentFormat: 'html', orderIndex: 43 });
  const faq = (await http.get('/admin/faqs')).find(row => row.id === id);
  assert.equal(faq.content_format, 'html');
  assert.equal(faq.order_index, 43);
  assert.equal(faq.answer, '<p>HTML</p>');
  console.log('PASS: FAQ format and display-order persistence');
} finally {
  for (const path of cleanup.reverse()) await http.delete(path);
  await http.post('/admin/auth/logout');
  // 2FA is one-way — reset the stored secret for the next run via D1 directly.
  execSync(
    `npx wrangler d1 execute miyomi-db --local --command "UPDATE admins SET totp_secret = NULL WHERE email = '${process.env.ADMIN_EMAIL || 'admin@miyomi.local'}';"`,
    { stdio: 'ignore' },
  );
  globalThis.fetch = nativeFetch;
}
console.log('PASS: disposable content rows deleted');

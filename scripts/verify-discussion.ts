import assert from 'node:assert/strict';
import { app } from '../worker/index.ts';
import type { Bindings } from '../worker/env';

// Called only by verify-security against disposable in-memory SQLite.
export async function verifyDiscussion(base: Bindings, admin: string) {
  const env = { ...base, COMMENTS_SECRET: 'test-only'.repeat(5), TURNSTILE_SECRET_KEY: 'test',
    VITE_TURNSTILE_SITE_KEY: 'test' };
  const origin = env.SITE_URL;
  const a = '/api/discussion/app/app-1', e = '/api/discussion/extension/ext-1';
  const moderation = '/api/admin/comments';
  const send = (path: string, cookie = '', data?: object, source = origin) =>
    app.request(origin + path, { method: data ? 'POST' : 'GET',
      headers: { Cookie: cookie, Origin: source, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined }, env, { waitUntil() {} } as ExecutionContext);
  const read = async (path: string, cookie = '', data?: object) => {
    const res = await send(path, cookie, data);
    assert(res.ok, path + ' ' + res.status + ' ' + (res.ok ? '' : await res.text()));
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    return (await res.json<any>()).data;
  };
  assert.equal((await read(a)).enabled, false);
  const oldFetch = globalThis.fetch;
  let redirectTokenRequest = false;
  globalThis.fetch = async (url, init) => {
    const host = new URL(String(url)).hostname;
    if (host === 'challenges.cloudflare.com')
      return Response.json({ success: init?.body?.toString().includes('response=verified'), action: 'discussion', hostname: 'miyomi.test' });
    assert.equal(init?.redirect, 'manual', 'Provider calls must use the Workers-compatible no-follow mode');
    if (host === 'openidconnect.googleapis.com') return Response.json({ sub: '123' });
    if (url === 'https://discord.com/api/v10/users/@me') return Response.json({ id: '123' });
    assert(['oauth2.googleapis.com', 'discord.com'].includes(host));
    assert(new URLSearchParams(String(init?.body)).has('code_verifier'));
    if (redirectTokenRequest)
      return Response.redirect('https://provider.test/new-token-endpoint', 307);
    return Response.json({ access_token: 'fixture' });
  };
  try {
    const cookies: string[] = [];
    for (const name of ['anilist', 'disqus']) {
      // Old credentials must not re-enable removed providers.
      Object.assign(env, { [name.toUpperCase() + '_CLIENT_ID']: 'old', [name.toUpperCase() + '_CLIENT_SECRET']: 'old' });
      assert.equal((await send('/api/discussion/login/' + name, '', { type: 'app', id: 'app-1' })).status, 503);
    }
    assert.equal((await read(e)).enabled, false);
    for (const name of ['google', 'discord']) {
      Object.assign(env, { [name.toUpperCase() + '_CLIENT_ID']: 'client', [name.toUpperCase() + '_CLIENT_SECRET']: 'secret' });
      const target = name === 'google' ? { type: 'app', id: 'app-1' } : { type: 'extension', id: 'ext-1' };
      const returnTo = name === 'google' ? '/software/app' : '/extensions/ext';
      const start = await send('/api/discussion/login/' + name, '', target);
      assert.equal(start.status, 200);
      const auth = new URL((await start.json<any>()).data.url);
      assert.equal(auth.searchParams.get('scope'), name === 'google' ? 'openid' : 'identify');
      assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
      assert(auth.searchParams.get('code_challenge'));
      const state = auth.searchParams.get('state');
      assert(state && !auth.searchParams.has('client_secret'));
      const flow = start.headers.get('set-cookie')!.split(';')[0];
      const path = '/api/discussion/callback/' + name + '?code=test&state=';
      assert.equal((await send(path + 'invalid', flow)).status, 400);
      const cancel = await send('/api/discussion/callback/' + name + '?error=access_denied&state=' + state, flow);
      assert.equal(cancel.headers.get('location'), returnTo + '#discussion-error');
      assert.equal(cancel.headers.get('referrer-policy'), 'no-referrer');
      assert(!cancel.headers.get('set-cookie')?.includes('__Host-miyomi-reader='));
      redirectTokenRequest = true;
      const redirected = await send(path + state, flow);
      redirectTokenRequest = false;
      assert.equal(redirected.headers.get('location'), returnTo + '#discussion-error');
      assert(!redirected.headers.getSetCookie().some(v => v.startsWith('__Host-miyomi-reader=')));
      const result = await send(path + state, flow);
      assert.equal(result.status, 303);
      assert.equal(result.headers.get('location'), returnTo + '#discussion');
      const session = result.headers.getSetCookie().find(v => v.startsWith('__Host-miyomi-reader='))!;
      assert.match(session, /HttpOnly.*Secure/);
      cookies.push(session.split(';')[0]);
    }
    const [author, helper] = cookies;
    assert.deepEqual((await read(a)).providers, ['google', 'discord']);
    assert.deepEqual((await read(e)).providers, ['google', 'discord']);
    env.DISCORD_CLIENT_SECRET = '';
    const googleOnly = await read(e, helper);
    assert.deepEqual(googleOnly.providers, ['google']);
    assert.equal(googleOnly.viewer, null);
    assert.equal((await send(e, helper, { action: 'create' })).status, 401);
    env.DISCORD_CLIENT_SECRET = 'secret';
    assert.notEqual((await read(a, author)).viewer.alias, (await read(a, helper)).viewer.alias);
    const create = { action: 'create', topic: 'Question', body: 'Any tips?', token: 'verified' };
    assert.equal((await send(a, '', create)).status, 401);
    assert.equal((await send(a, author, create, 'https://other.test')).status, 403);
    assert.equal((await send(a, author, { ...create, token: '' })).status, 403);
    await read(a, author, create);
    const anonymous = await read(a);
    assert.equal(anonymous.viewer, null);
    assert.equal(anonymous.items[0].mine, false);
    assert.match(anonymous.items[0].alias, /^[0-9a-f]{8}$/);
    assert.deepEqual(Object.keys(anonymous.items[0]).sort(), [
      'alias', 'body', 'created', 'edited', 'helpful', 'id', 'liked', 'mine', 'replies',
      'reported', 'solution', 'solved', 'topic',
    ]);
    assert.equal((await send(a, author, create)).status, 429);
    await read(e, helper, { ...create, body: 'Extension question' });
    const [post] = (await read(a, author)).items;
    assert(post.mine && !post.reader && !post.identity);
    const commentId = post.id;
    assert.equal((await send(a, helper, { ...create, topic: 'Reply', commentId })).status, 400);
    assert.equal((await send(a, helper, { action: 'edit', commentId, body: 'No' })).status, 403);
    assert.equal((await send(e, helper, { ...create, parent: commentId })).status, 404);
    await read(a, helper, { ...create, parent: commentId, body: 'Check the guide.' });
    await read(a, helper, { action: 'helpful', commentId });
    await read(a, helper, { action: 'helpful', commentId });
    const [voted] = (await read(a, helper)).items;
    assert.equal(voted.replies, 1);
    assert.equal(voted.helpful, 1);
    assert(voted.liked && !voted.mine);
    assert(!(await read(a)).items[0].liked);
    const reply = (await read(a + '?parent=' + commentId, author)).items[0];
    await read(a, author, { action: 'solution', commentId: reply.id, value: true });
    assert((await read(a)).items[0].solved);
    await read(a, helper, { action: 'report', commentId });
    assert.equal((await send(moderation, author)).status, 401);
    const [reported] = (await read(moderation, admin)).items;
    assert.equal(reported.id, commentId);
    assert.equal(reported.reports, 1);
    const change = (action: string) => read(moderation + '/' + commentId, admin, { action });
    await change('hide');
    assert.equal((await read(a)).total, 0);
    assert.equal((await send(a + '?parent=' + commentId)).status, 404);
    await change('restore');
    assert.equal((await read(a)).total, 1);
    assert.equal((await read(moderation, admin)).items.length, 0);
    await change('ban');
    assert.equal((await send(a, author, { action: 'delete', commentId })).status, 403);
    await change('unban');
    await read(a, author, { action: 'edit', commentId, body: 'Updated', token: 'verified' });
    assert.equal((await read(a)).items[0].body, 'Updated');
    await read(a, author, { action: 'delete', commentId });
    assert.equal((await read(a)).items[0].topic, 'deleted');
    assert.equal((await read(a + '?parent=' + commentId)).total, 1);
    const ext = (await read(e, helper)).items[0];
    assert(ext.mine);
    await read(e, helper, { action: 'delete', commentId: ext.id });
    assert.equal((await read(e)).total, 0);
    await read(e, author, { ...create, body: 'Setup help' });
    const question = (await read(e)).items[0].id;
    await read(e, helper, { ...create, parent: question, body: 'See setup instructions' });
    const answer = (await read(e + '?parent=' + question)).items[0].id;
    await read(e, author, { action: 'delete', commentId: question });
    assert.equal((await read(e)).items[0].replies, 1);
    await read(e, helper, { action: 'delete', commentId: answer });
    assert.equal((await read(e)).total, 0);
    await read('/api/discussion/logout', helper, {});
    assert.equal((await read(e, helper)).viewer, null);
  } finally {
    globalThis.fetch = oldFetch;
  }
}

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
    const queue = (group = 'pending') => read(moderation + '?group=' + group, admin);
    async function decide(item: { id: string; status: string; edited: string | null }, action = 'approve') {
      return read(moderation + '/' + item.id, admin, { action, status: item.status, edited: item.edited });
    }
    async function approveNext() {
      const pending = await read(moderation, admin);
      assert.equal(pending.counts.pending, 1);
      const [item] = pending.items;
      assert.equal(item.status, 'pending');
      await decide(item);
      assert.equal((await send(moderation + '/' + item.id, admin, { action: 'approve', status: 'pending', edited: item.edited })).status, 409);
      return item;
    }
    assert.deepEqual(await read(a, author, create), { pending: true });
    assert.equal((await read(a)).total, 0);
    const pending = (await queue()).items[0];
    assert.equal((await send(a + '?parent=' + pending.id)).status, 404);
    assert.equal((await send(moderation + '/' + pending.id, author, {action:'approve'})).status, 401);
    await approveNext();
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
    assert.equal((await read(e)).total, 0);
    await approveNext();
    const [post] = (await read(a, author)).items;
    assert(post.mine && !post.reader && !post.identity);
    const commentId = post.id;
    assert.equal((await send(a, helper, { ...create, topic: 'Reply', commentId })).status, 400);
    assert.equal((await send(a, helper, { action: 'edit', commentId, body: 'No' })).status, 403);
    assert.equal((await send(e, helper, { ...create, parent: commentId })).status, 404);
    await read(a, helper, { ...create, parent: commentId, body: 'Check the guide.' });
    assert.equal((await read(a)).items[0].replies, 0);
    assert.equal((await read(a + '?parent=' + commentId)).total, 0);
    await approveNext();
    await read(a, helper, { action: 'helpful', commentId });
    await read(a, helper, { action: 'helpful', commentId });
    const [voted] = (await read(a, helper)).items;
    assert.equal(voted.replies, 1);
    assert.equal(voted.helpful, 1);
    assert(voted.liked && !voted.mine);
    assert(!(await read(a)).items[0].liked);
    const reply = (await read(a + '?parent=' + commentId, author)).items[0];
    await read(a, helper, { action: 'edit', commentId: reply.id, body: 'Read the setup guide.', token: 'verified' });
    assert.equal((await read(a)).items[0].replies, 0);
    assert.equal((await read(a + '?parent=' + commentId)).total, 0);
    await approveNext();
    await read(a, author, { action: 'solution', commentId: reply.id, value: true });
    assert((await read(a)).items[0].solved);
    await read(a, helper, { action: 'report', commentId });
    assert.equal((await send(moderation, author)).status, 401);
    const [reported] = (await queue('reported')).items;
    assert.equal(reported.id, commentId);
    assert.equal(reported.reports, 1);
    const change = (action: string) => read(moderation + '/' + commentId, admin, { action });
    await decide(reported, 'reject');
    assert.equal((await read(a)).total, 0);
    assert.equal((await send(a + '?parent=' + commentId)).status, 404);
    await decide((await queue('rejected')).items[0]);
    assert.equal((await queue('reported')).counts.reported, 1);
    await change('dismiss');
    assert.equal((await read(a)).total, 1);
    assert.equal((await read(moderation, admin)).items.length, 0);
    await change('ban');
    assert.equal((await send(a, author, { action: 'delete', commentId })).status, 403);
    await change('unban');
    await read(a, author, { action: 'edit', commentId, body: 'Updated', token: 'verified' });
    assert.equal((await read(a)).total, 0);
    assert.equal((await send(a + '?parent=' + commentId)).status, 404);
    await approveNext();
    assert.equal((await read(a)).items[0].body, 'Updated');
    await read(a, author, { action: 'delete', commentId });
    assert.equal((await read(a)).items[0].topic, 'deleted');
    assert.equal((await read(a + '?parent=' + commentId)).total, 1);
    const ext = (await read(e, helper)).items[0];
    assert(ext.mine);
    await read(e, helper, { action: 'edit', commentId: ext.id, body: 'Revised extension', token: 'verified' });
    assert.equal((await read(e)).total, 0);
    await approveNext();
    await read(e, helper, { action: 'delete', commentId: ext.id });
    assert.equal((await read(e)).total, 0);
    await read(e, author, { ...create, body: 'Setup help' });
    await approveNext();
    const question = (await read(e)).items[0].id;
    await read(e, helper, { ...create, parent: question, body: 'See setup instructions' });
    assert.equal((await read(e)).items[0].replies, 0);
    await approveNext();
    const answer = (await read(e + '?parent=' + question)).items[0].id;
    await read(e, helper, { action: 'edit', commentId: answer, body: 'Start with step one.', token: 'verified' });
    assert.equal((await read(e)).items[0].replies, 0);
    await approveNext();
    const published = await queue('published');
    await decide(published.items.find((row: {id: string}) => row.id === question), 'delete');
    assert.equal((await read(e)).items[0].topic, 'deleted');
    assert.equal((await read(e)).items[0].replies, 1);
    await read(e, helper, { action: 'delete', commentId: answer });
    assert.equal((await read(e)).total, 0);
    await read(e, author, { ...create, body: 'Review this text' });
    const filtered = await read(moderation + '?q=review&listing=Ext&sort=reports', admin);
    assert.equal(filtered.counts.pending, 1);
    const [last] = filtered.items;
    assert.equal(last.extension, 'Ext');
    assert.equal(last.app, null);
    assert.equal((await read(moderation + '?reader=' + last.alias + '&date=' + last.created.slice(0, 10), admin)).counts.pending, 1);
    await decide(last, 'ban');
    assert.equal((await send(moderation + '/' + last.id, admin, {action:'approve', status:'pending', edited:null})).status,409);
    await decide(last, 'delete');
    const blocked = await read(moderation + '?group=all&report=blocked', admin);
    assert(blocked.items.some((row: {id: string}) => row.id === last.id));
    await decide(last, 'unban');
    assert.equal((await read(e)).total, 0);
    assert.equal((await queue()).counts.pending, 0);
    await read('/api/discussion/logout', helper, {});
    assert.equal((await read(e, helper)).viewer, null);
  } finally {
    globalThis.fetch = oldFetch;
  }
}

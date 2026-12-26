import type { Context } from 'hono';
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from 'hono/cookie';
import { and, eq, gt } from 'drizzle-orm';
import type { Bindings } from '../env';
import { apps, extensions, readers, readerSessions } from '../db/schema.ts';
import { createDb } from './db.ts';
import { clientIp, fail, ok, type AppEnv } from './http.ts';
import { consumeLimit } from './rate-limit.ts';

type Ctx = Context<AppEnv>;
const providers = {
  google: ['https://accounts.google.com/o/oauth2/v2/auth', 'https://oauth2.googleapis.com/token', 'openid'],
  discord: ['https://discord.com/oauth2/authorize', 'https://discord.com/api/oauth2/token', 'identify'],
  anilist: ['https://anilist.co/api/v2/oauth/authorize', 'https://anilist.co/api/v2/oauth/token', ''],
  disqus: ['https://disqus.com/api/oauth/2.0/authorize/', 'https://disqus.com/api/oauth/2.0/access_token/', 'read'],
} as const;
type Provider = keyof typeof providers;
const names = Object.keys(providers) as Provider[];
const credentials = (env: Bindings, name: Provider) => ({
  client_id: env[`${name.toUpperCase()}_CLIENT_ID`] as string,
  client_secret: env[`${name.toUpperCase()}_CLIENT_SECRET`] as string,
});
export function available(env: Bindings) {
  if (!env.COMMENTS_SECRET || env.COMMENTS_SECRET.length < 32 ||
      !env.TURNSTILE_SECRET_KEY || !env.VITE_TURNSTILE_SITE_KEY) return [];
  return names.filter(name => {
    const { client_id, client_secret } = credentials(env, name);
    return !!client_id && !!client_secret;
  });
}

export async function listing(c: Ctx, type: string, id: string) {
  if (!['app', 'extension'].includes(type) || typeof id !== 'string' || !id || id.length > 64) return null;
  const t = type === 'app' ? apps : extensions;
  const [row] = await createDb(c.env.DB).select({ slug: t.slug }).from(t)
    .where(and(eq(t.id, id), eq(t.status, 'approved'))).limit(1);
  if (!row) return null;
  return (type === 'app' ? '/software/' : '/extensions/') + encodeURIComponent(row.slug || id);
}

const random = () => crypto.randomUUID() + crypto.randomUUID();
const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const bytes = (s: string) => new TextEncoder().encode(s);
const digest = async (s: string) => encode(await crypto.subtle.digest('SHA-256', bytes(s)));
async function identity(subject: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', bytes('reader:' + secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return encode(await crypto.subtle.sign('HMAC', key, bytes(subject)));
}

const session = '__Host-miyomi-reader';
const flow = '__Host-miyomi-login';
const cookie = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;
const lifetime = 7 * 86400;
const callback = (c: Ctx, name: Provider) => new URL('/api/discussion/callback/' + name, c.env.SITE_URL).href;
const usePkce = (name: Provider) => name === 'google' || name === 'discord';

export async function currentReader(c: Ctx) {
  const value = getCookie(c, session);
  if (!value || value.length !== 72) return null;
  const [row] = await createDb(c.env.DB).select({
    id: readers.id, banned: readers.banned, provider: readerSessions.provider,
  }).from(readerSessions).innerJoin(readers, eq(readers.id, readerSessions.reader))
    .where(and(eq(readerSessions.digest, await digest(value)), gt(readerSessions.expires, Date.now()))).limit(1);
  return row || null;
}
export async function logout(c: Ctx) {
  const token = getCookie(c, session);
  if (token) await createDb(c.env.DB).delete(readerSessions).where(eq(readerSessions.digest, await digest(token)));
  deleteCookie(c, session, cookie);
  deleteCookie(c, flow, cookie);
  return ok(c, true);
}

export async function beginLogin(c: Ctx) {
  const name = c.req.param('provider') as Provider;
  if (!available(c.env).includes(name) || new URL(c.req.url).origin !== new URL(c.env.SITE_URL).origin)
    return fail(c, 503, 'Sign-in is unavailable on this host.');
  if (!await consumeLimit(c.env.DB, clientIp(c), 'discussion:login', 600, 20))
    return fail(c, 429, 'Please wait before signing in again.');
  const body = await c.req.json().catch(() => null);
  const path = await listing(c, body?.type, body?.id);
  if (!path) return fail(c, 404, 'Listing unavailable.');
  const [authorize, , scope] = providers[name];
  const state = random();
  const verifier = random();
  const params = new URLSearchParams({
    client_id: credentials(c.env, name).client_id, redirect_uri: callback(c, name),
    response_type: 'code', state,
  });
  if (scope) params.set('scope', scope);
  if (usePkce(name)) {
    params.set('code_challenge', await digest(verifier));
    params.set('code_challenge_method', 'S256');
  }
  await setSignedCookie(c, flow, btoa(JSON.stringify({ name, state, path, verifier, until: Date.now() + 600000 })),
    'login:' + c.env.COMMENTS_SECRET, { ...cookie, maxAge: 600 });
  return ok(c, { url: authorize + '?' + params });
}

async function json(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Provider unavailable');
  return response.json<Record<string, unknown>>();
}
async function getSubject(c: Ctx, name: Provider, code: string, verifier: string) {
  const fields = {
    ...credentials(c.env, name), grant_type: 'authorization_code', code, redirect_uri: callback(c, name),
    ...(usePkce(name) ? { code_verifier: verifier } : {}),
  };
  const token = await json(providers[name][1], {
    method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(fields),
  });
  if (typeof token.access_token !== 'string' || !token.access_token) throw new Error('No token');
  // Tokens are used only inside this exchange. Never persist or log them.
  const headers = { Authorization: 'Bearer ' + token.access_token };
  let subject: unknown;
  switch (name) {
    case 'google':
      subject = (await json('https://openidconnect.googleapis.com/v1/userinfo', { headers })).sub;
      break;
    case 'discord':
      subject = (await json('https://discord.com/api/v10/users/@me', { headers })).id;
      break;
    case 'anilist': {
      const result = await json('https://graphql.anilist.co', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'query { Viewer { id } }' }),
      });
      subject = (result.data as { Viewer?: { id: number } })?.Viewer?.id;
      break;
    }
    case 'disqus':
      subject = token.user_id;
      break;
  }
  if (!(typeof subject === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(subject)) &&
      !(typeof subject === 'number' && Number.isSafeInteger(subject) && subject > 0))
    throw new Error('No verified identity');
  return identity(name + ':' + subject, c.env.COMMENTS_SECRET!);
}

export async function finishLogin(c: Ctx) {
  const name = c.req.param('provider') as Provider;
  const { code, state, iss } = c.req.query();
  const value = await getSignedCookie(c, 'login:' + c.env.COMMENTS_SECRET, flow);
  if (!value || !available(c.env).includes(name) || new URL(c.req.url).origin !== new URL(c.env.SITE_URL).origin)
    return fail(c, 400, 'Sign-in expired. Return to the listing and try again.');
  const pending = JSON.parse(atob(value));
  if (pending.name !== name || !state || state !== pending.state || pending.until < Date.now() ||
    (iss && name === 'discord' && iss !== 'https://discord.com') ||
    (iss && name === 'google' && iss !== 'https://accounts.google.com'))
    return fail(c, 400, 'Sign-in could not be verified.');
  deleteCookie(c, flow, cookie);
  const back = (failed: boolean) => c.redirect(pending.path + (failed ? '#discussion-error' : '#discussion'), 303);
  if (!code || code.length > 4096) return back(true);
  try {
    const subject = await getSubject(c, name, code, pending.verifier);
    const db = createDb(c.env.DB);
    await db.insert(readers).values({ id: crypto.randomUUID(), identity: subject }).onConflictDoNothing();
    const [reader] = await db.select({ id: readers.id }).from(readers).where(eq(readers.identity, subject));
    const token = random();
    await db.insert(readerSessions).values({
      reader: reader.id, digest: await digest(token), provider: name, expires: Date.now() + lifetime * 1000,
    });
    setCookie(c, session, token, { ...cookie, maxAge: lifetime });
    return back(false);
  } catch {
    return back(true);
  }
}

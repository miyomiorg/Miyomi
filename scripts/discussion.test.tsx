// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Discussion from '../src/components/discussion/Discussion';
import { ListingDiscussion } from '../src/components/discussion/ListingDiscussion';
import { discussionApi, type DiscussionPage, type Listing } from '../src/services/api/discussion';

let verify: (token: string) => void;
vi.mock('react-turnstile', () => ({ default: ({ onVerify }) => {
  verify = onVerify;
  return null;
} }));
let root: Root;
let el: HTMLDivElement;
const page: DiscussionPage = {
  enabled: true, viewer: null, providers: ['google', 'discord'],
  canSolve: false, items: [], total: 0, size: 10,
};
const target: Listing = { type: 'app', id: 'fixture', name: 'Reader' };
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps discussion requests off the initial listing render', async () => {
  const fetch = vi.spyOn(discussionApi, 'page').mockResolvedValue(page);
  const observe = vi.fn();
  vi.stubGlobal('IntersectionObserver', class { observe = observe; disconnect() {} });
  await act(async () => root.render(createElement(ListingDiscussion, target)));
  expect(fetch).not.toHaveBeenCalled();
  expect(observe).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('scroll'));
  expect(observe).toHaveBeenCalledOnce();
});

it.each(['app', 'extension'] as const)('shows the configured sign-ins and restores a %s draft only on its own listing', async type => {
  const fetch = vi.spyOn(discussionApi, 'page').mockResolvedValue(page);
  const key = 'miyomi:discussion:' + type + ':fixture';
  sessionStorage.setItem(key, JSON.stringify({ body: 'My question', topic: 'Question', until: Date.now() + 60000 }));
  await act(async () => root.render(createElement(Discussion, { target: { ...target, type } })));
  expect(fetch.mock.calls[0][0].type).toBe(type);
  expect(el.querySelector('textarea')?.value).toBe('My question');
  expect(sessionStorage.getItem(key)).toBeNull();
  expect([...el.querySelectorAll('.dc-login button')].map(b => b.textContent))
    .toEqual(['Google', 'Discord']);
  expect(el.querySelector('.dc-send button')).toBeNull();
  await act(async () => root.render(createElement(Discussion, { key: 'next', target: { ...target, type, id: 'next' } })));
  expect(el.querySelector('textarea')?.value).toBe('');
});

it.each([
  ['app', {}, 'Comment pending review'],
  ['extension', { parent: 'test' }, 'Reply pending review'],
  ['app', { edit: 'test' }, 'Edit pending review'],
] as const)('explains moderation after saving a %s draft %j', async (type, draft, message) => {
  vi.spyOn(discussionApi, 'page').mockResolvedValue({
    ...page, viewer: { alias: '12345678', provider: 'google', banned: false },
  });
  const save = vi.spyOn(discussionApi, 'change').mockResolvedValue({ pending: true });
  sessionStorage.setItem('miyomi:discussion:' + type + ':fixture', JSON.stringify({
    ...draft, body: 'Waiting for approval', topic: 'General', until: Date.now() + 60000,
  }));
  await act(async () => root.render(createElement(Discussion, { target: { ...target, type } })));
  await act(async () => verify('verified'));
  await act(async () => el.querySelector<HTMLButtonElement>('.dc-send button')!.click());
  expect(save).toHaveBeenCalledOnce();
  expect(el.querySelector('.dc-notice')?.textContent).toContain(message);
  expect(el.querySelector('textarea')?.value).toBe('');
  expect(el.querySelector('.dc-thread')).toBeNull();
});

it('shows only Google when Discord is not configured', async () => {
  vi.spyOn(discussionApi, 'page').mockResolvedValue({ ...page, providers: ['google'] });
  await act(async () => root.render(createElement(Discussion, { target })));
  expect([...el.querySelectorAll('.dc-login button')].map(b => b.textContent)).toEqual(['Google']);
});

it('keeps an edit as an edit after sign-in and confirms before dropping the draft', async () => {
  vi.spyOn(discussionApi, 'page').mockResolvedValue({
    ...page, viewer: { provider: 'discord', alias: 'abc12345', banned: false },
  });
  const logout = vi.spyOn(discussionApi, 'logout').mockResolvedValue(true);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  sessionStorage.setItem('miyomi:discussion:app:fixture', JSON.stringify({
    body: 'Corrected instructions', topic: 'General', edit: 'post-to-edit', until: Date.now() + 60000,
  }));
  await act(async () => root.render(createElement(Discussion, { target })));
  expect(el.querySelector('.dc-send button')?.textContent).toBe('Save');
  await act(async () => el.querySelector<HTMLButtonElement>('.dc-account button')!.click());
  expect(confirm).toHaveBeenCalledOnce();
  expect(logout).not.toHaveBeenCalled();
  expect(el.querySelector('textarea')?.value).toBe('Corrected instructions');
});

it('does not offer unconfigured sign-ins', async () => {
  vi.spyOn(discussionApi, 'page').mockResolvedValue({ ...page, enabled: false, providers: [] });
  await act(async () => root.render(createElement(Discussion, { target })));
  expect(el.querySelector('button')).toBeNull();
  expect(el.textContent).toContain('unavailable');
});

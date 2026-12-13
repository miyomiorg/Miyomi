// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ListingTutorials } from '../src/components/ListingTutorials';
import { ListingTags, visibleTags } from '../src/components/ListingTags';
import { parseYouTubeId, tutorialIssue } from '../src/utils/youtube';
import { prepareAppPayload, prepareExtensionPayload } from '../worker/routes/admin/content';

const video = 'https://youtu.be/kBxUvDlEIwQ';
const guide = { title: 'Set up Usagi', url: '/guides/how-to-setup-usagi', type: 'guide' } as const;
let root: Root;
let el: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

it('deduplicates only the displayed tags and expands long lists', async () => {
  const tags = ['ios', ' manga ', 'Free', 'free', 'ABC', 'Ad-free', 'Reader', 'Test'];
  const labels = visibleTags({ tags, types: ['Manga'], platforms: ['iOS'] });
  expect(labels).toEqual(['Free', 'Ad-free', 'Reader', 'ABC', 'Test']);
  expect(tags.length).toBe(8);
  await act(async () => root.render(createElement(ListingTags, { labels })));
  expect(el.textContent).toContain('+2 more');
  await act(async () => el.querySelector('button')!.click());
  expect(el.textContent).toContain('Test');
});

it('supports share, watch, Shorts, embed and live links from YouTube only', () => {
  for (const link of [video, 'm.youtube.com/watch?other=1&v=kBxUvDlEIwQ',
    'youtube.com/shorts/kBxUvDlEIwQ?si=abc', 'www.youtube-nocookie.com/embed/kBxUvDlEIwQ',
    'https://www.youtube.com/live/kBxUvDlEIwQ']) expect(parseYouTubeId(link)).toBe('kBxUvDlEIwQ');
  for (const link of ['https://notyoutube.com/watch?v=kBxUvDlEIwQ', 'https://example.org/?v=kBxUvDlEIwQ',
    'https://youtu.be/bad', 'https://youtube.com/@example']) expect(parseYouTubeId(link)).toBeNull();
  expect(tutorialIssue([{ ...guide, videoUrl: 'bad link' }])).toBeTruthy();
  expect(tutorialIssue([guide])).toBeUndefined();
});

it('omits the section without tutorials and shows guide-only entries without an embed', async () => {
  await act(async () => root.render(createElement(ListingTutorials, { tutorials: [] })));
  expect(el.innerHTML).toBe('');
  await act(async () => root.render(createElement(ListingTutorials, { tutorials: [guide] })));
  expect(el.querySelector('a')?.getAttribute('href')).toBe(guide.url);
  expect(el.querySelector('iframe, img, button')).toBeNull();
});

it('retains a written link on both saves and loads the YouTube player only on demand', async () => {
  const tutorials = [{ ...guide, videoUrl: video }];
  for (const prepare of [prepareAppPayload, prepareExtensionPayload]) {
    expect(prepare({ tutorials }, true).payload.tutorials).toEqual(tutorials);
  }
  await act(async () => root.render(createElement(ListingTutorials, { tutorials })));
  expect(el.querySelector('iframe')).toBeNull();
  expect(el.querySelector('.tutorial-caption a')?.getAttribute('href')).toBe(guide.url);
  await act(async () => el.querySelector('button')!.click());
  expect(el.querySelector('iframe')?.src).toContain('https://www.youtube-nocookie.com/embed/kBxUvDlEIwQ');
});

it('preserves legacy external video links without embedding unknown hosts', async () => {
  const url = 'https://example.org/watch?v=kBxUvDlEIwQ';
  await act(async () => root.render(createElement(ListingTutorials, {
    tutorials: [{ type: 'video', url, title: 'External' }],
  })));
  expect(el.querySelector('iframe, button')).toBeNull();
  expect(el.querySelector('a')?.href).toBe(url);
});

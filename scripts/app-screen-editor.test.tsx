// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppScreenEditor } from '../src/components/admin/AppScreenEditor';
import { prepareScreenshot, type DraftScreen } from '../src/lib/prepareScreenshot';

const sources = ['one', 'two', 'three', 'four'].map(name => ({
  source: 'GitHub' as const, url: 'https://raw.githubusercontent.com/example/app/main/' + name + '.png',
}));
vi.mock('../src/services/api/screenshotDiscovery', () => ({
  findScreens: async () => sources,
  candidateImage: async ({ url }: { url: string }) => new File(['test'], url.split('/').pop()!),
}));
vi.mock('../src/lib/prepareScreenshot', () => ({
  prepareScreenshot: vi.fn(async (file: File) => ({ thumb: file.name, full: file.name })),
}));

let host: HTMLDivElement;
let root: Root;
const change = vi.fn();
const revoke = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:preview', revokeObjectURL: revoke });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function render(items: DraftScreen[] = []) {
  await act(async () => root.render(createElement(AppScreenEditor, {
    name: 'Example', repo: 'example/app', site: '', items, disabled: false, onBusy: vi.fn(), onChange: change,
  })));
}

async function press(text: string) {
  const target = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text));
  if (!target) throw Error('Missing button ' + text);
  await act(async () => target.click());
}

async function upload(names: string[]) {
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: names.map(n => new File(['image'], n)) });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

it('opens queued suggestions without a search and waits for explicit selection', async () => {
  await act(async () => root.render(createElement(AppScreenEditor, {
    name: 'Example', repo: 'example/app', site: '', items: [], disabled: false,
    onBusy: vi.fn(), onChange: change, suggestions: sources,
  })));
  expect(host.querySelectorAll('.screen-options button')).toHaveLength(3);
  expect(change).not.toHaveBeenCalled();
  await press('one.png');
  await press('Add 1 screenshot');
  expect(change).toHaveBeenCalledOnce();
  expect(host.textContent).toContain('Ready for your approval.');
});

it('keeps picks across result pages and appends them in tap order in one update', async () => {
  await render();
  await press('Find screenshots');
  await press('two.png');
  await press('one.png');
  await press('two.png');
  await press('More images');
  await press('four.png');
  await press('Previous images');
  await press('two.png');
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(2);
  expect(change).not.toHaveBeenCalled();
  await press('Add 3 screenshots');
  expect(change).toHaveBeenCalledOnce();
  expect(change.mock.calls[0][0].map((row: DraftScreen) => row.thumb)).toEqual(['one.png', 'four.png', 'two.png']);
});

it('limits a device selection to the available slots and keeps existing images', async () => {
  const original = { thumb: 'saved', full: 'full' };
  await render([original]);
  expect(host.querySelector('input[multiple]')).toBeTruthy();
  await upload(['1', '2', '3']);
  expect(prepareScreenshot).not.toHaveBeenCalled();
  await upload(['1', '2']);
  expect(change).toHaveBeenCalledOnce();
  expect(change.mock.calls[0][0]).toEqual([original, { thumb: '1', full: '1' }, { thumb: '2', full: '2' }]);
});

it('discards incomplete batches and keeps replacement single-select', async () => {
  await render([{ thumb: 'saved', full: 'full' }]);
  vi.mocked(prepareScreenshot).mockResolvedValueOnce({ thumb: 'small', full: 'large' })
    .mockRejectedValueOnce(Error('Invalid image'));
  await upload(['a', 'b']);
  expect(change).not.toHaveBeenCalled();
  expect(revoke).toHaveBeenCalledWith('small');
  expect(revoke).toHaveBeenCalledWith('large');
  await press('Edit');
  expect(host.querySelector('input[multiple]')).toBeNull();
  await press('Find replacement');
  await press('two.png');
  expect(change).toHaveBeenCalledWith([{ thumb: 'two.png', full: 'two.png' }]);
});

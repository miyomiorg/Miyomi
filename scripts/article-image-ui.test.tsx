// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AdminArticleImageUpload, articleImageHtml } from '../src/components/admin/AdminArticleImageUpload';

let root: Root;
let container: HTMLDivElement;
const url = 'https://i.ibb.co/test/cover.png';
function button(text: string) {
    const b = [...container.querySelectorAll('button')].find(x => x.textContent?.trim() === text);
    if (!b) throw new Error('Button unavailable: ' + text);
    return b;
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('waits for an explicit upload click, then hands the hosted URL to the editor', async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: { url, width: 1200, height: 675 } }));
    const onUploaded = vi.fn(() => true);
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AdminArticleImageUpload, { label: 'Upload article image', onUploaded })));
    await act(async () => button('Upload article image').click());
    const file = container.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(file, 'files', { value: [new File(['test'], 'cover.png', { type: 'image/png' })] });
    await act(async () => file.dispatchEvent(new Event('change', { bubbles: true })));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('even if the article is a draft');
    await act(async () => button('Upload to ImgBB').click());
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/article-images', expect.objectContaining({ method: 'POST', credentials: 'same-origin' }));
    expect(onUploaded).toHaveBeenCalledWith({ url, width: 1200, height: 675, alt: '' });
    expect(container.textContent).toContain('Image added.');
});

it('gives a safe markup fallback when the raw editor cannot insert at the caret', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true, data: { url, width: 1200, height: 675 } })));
    await act(async () => root.render(createElement(AdminArticleImageUpload, {
        label: 'Upload article image', onUploaded: () => false,
    })));
    await act(async () => button('Upload article image').click());
    const file = container.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(file, 'files', { value: [new File(['test'], 'cover.png', { type: 'image/png' })] });
    await act(async () => file.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => button('Upload to ImgBB').click());
    expect(container.querySelector('textarea')?.value).toContain(url);
    expect(button('Copy image HTML')).toBeTruthy();
    expect(articleImageHtml({ url, alt: '<A & "B">', width: 1, height: 1 })).toContain('alt="&lt;A &amp; &quot;B&quot;&gt;"');
});

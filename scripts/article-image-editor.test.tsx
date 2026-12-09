// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AdminBlogPostEditorPage } from '../src/pages/admin/AdminBlogPostEditorPage';
import { adminBlogApi } from '../src/services/api';

vi.mock('../src/hooks/useAdmin', () => ({ useResourceAccess: () => ({ canWrite: true }) }));
vi.mock('../src/services/api', () => ({
    adminBlogApi: {
        list: vi.fn(async () => ({ items: [], total: 0 })),
        get: vi.fn(async () => ({ title: 'Disposable draft', slug: 'disposable', content: '<p>Test</p>' })),
        update: vi.fn(),
    },
}));

it('saves an inserted body image and replacement thumbnail, retaining uploads completed in Preview', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    const click = async (label: string, scope: ParentNode = container) => {
        const button = [...scope.querySelectorAll('button')].find(el => el.textContent?.trim() === label);
        expect(button, label).toBeDefined();
        await act(async () => button!.click());
    };
    const begin = async (label: string) => {
        await click(label);
        const file = container.querySelector<HTMLInputElement>('input[type=file]')!;
        Object.defineProperty(file, 'files', { configurable: true, value: [new File(['fixture'], 'test.png', { type: 'image/png' })] });
        await act(async () => file.dispatchEvent(new Event('change', { bubbles: true })));
        await click('Upload image');
    };
    const response = (name: string) => Response.json({ success: true, data: { url: 'https://i.ibb.co/test/' + name + '.png', width: 1, height: 1 } });
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    try {
        await act(async () => root.render(<MemoryRouter initialEntries={['/edit/test']}><Routes><Route path="/edit/:id" element={<AdminBlogPostEditorPage />} /></Routes></MemoryRouter>));
        await click('HTML');
        const source = container.querySelector<HTMLTextAreaElement>('textarea[placeholder="Enter HTML here..."]')!;
        source.setSelectionRange(source.value.length, source.value.length);
        provider.mockResolvedValueOnce(response('body'));
        await begin('Upload article image');
        expect(source.value).toContain('src="https://i.ibb.co/test/body.png"');

        let finish!: (r: Response) => void;
        provider.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
        await begin('Upload article image');
        await click('Preview');
        await act(async () => finish(response('pending')));
        await click('HTML');
        expect(container.querySelector<HTMLTextAreaElement>('[aria-label="Hosted image HTML"]')?.value).toContain('pending.png');
        await click('Close upload');

        for (const cover of ['first-cover', 'second-cover']) {
            provider.mockResolvedValueOnce(response(cover));
            await begin('Upload thumbnail');
        }
        await click('Save Draft');
        expect(adminBlogApi.update).toHaveBeenCalledWith('test', expect.objectContaining({
            status: 'draft', content: expect.stringContaining('body.png'),
            thumbnailUrl: 'https://i.ibb.co/test/second-cover.png', ogImageUrl: null,
        }));
        await click('Remove thumbnail');
        await click('Save Draft');
        expect(adminBlogApi.update).toHaveBeenLastCalledWith('test', expect.objectContaining({
            thumbnailUrl: null, thumbnailAlt: null, content: expect.stringContaining('body.png'),
        }));
    } finally {
        await act(async () => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    }
});

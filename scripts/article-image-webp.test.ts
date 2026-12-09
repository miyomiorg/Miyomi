import { afterEach, expect, it, vi } from 'vitest';
import { optimizeArticleImage } from '../src/lib/optimizeArticleImage';

afterEach(() => vi.unstubAllGlobals());

const jpeg = new File([Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)], 'photo.jpg', { type: 'image/jpeg' });

function mockEncoder(result: Blob | null) {
    const bitmap = { width: 100, height: 50, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    const canvas = {
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: vi.fn((callback: BlobCallback) => callback(result)),
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    return { bitmap, canvas };
}

it('selects a smaller WebP and releases the bitmap', async () => {
    const webp = new Blob(['x'], { type: 'image/webp' });
    const { bitmap, canvas } = mockEncoder(webp);
    expect(await optimizeArticleImage(jpeg)).toBe(webp);
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.9);
    expect(bitmap.close).toHaveBeenCalledOnce();
});

it('retains the original for unsupported, empty or larger output', async () => {
    for (const output of [null, new Blob(['x'], { type: 'image/png' }),
        new Blob([], { type: 'image/webp' }), new Blob(['larger'], { type: 'image/webp' })]) {
        mockEncoder(output);
        expect(await optimizeArticleImage(jpeg)).toBe(jpeg);
    }
});

it('skips existing WebP and animation control chunks before decoding', async () => {
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);
    const header = new Uint8Array(45);
    header.set([137, 80, 78, 71, 13, 10, 26, 10]);
    header.set([0, 0, 0, 13, 73, 72, 68, 82], 8);
    header.set([97, 99, 84, 76], 37);
    for (const file of [new File([header], 'moving.png', { type: 'image/png' }),
        new File(['existing'], 'image.webp', { type: 'image/webp' })]) {
        expect(await optimizeArticleImage(file)).toBe(file);
    }
    expect(decode).not.toHaveBeenCalled();
});

// A full-size RGBA canvas and its decoded source both consume memory on mobile.
const MAX_PIXELS = 16_777_216;
const WEBP_QUALITY = 0.9;

async function isStaticPng(file: File): Promise<boolean> {
    const data = new DataView(await file.arrayBuffer());
    if (data.byteLength < 33 || data.getUint32(0) !== 0x89504e47 ||
        data.getUint32(4) !== 0x0d0a1a0a) return false;
    if (data.getUint32(16) * data.getUint32(20) > MAX_PIXELS) return false;

    // APNG's animation control chunk must appear before the first image data.
    for (let pos = 8; pos + 12 <= data.byteLength;) {
        const type = data.getUint32(pos + 4);
        if (type === 0x6163544c) return false; // acTL
        if (type === 0x49444154) return true; // IDAT
        pos += data.getUint32(pos) + 12;
    }
    return false;
}

const THUMBNAIL_BYTES = 300 * 1024;

export async function optimizeArticleImage(file: File, thumbnail = false): Promise<Blob> {
    const prepared = await encodeImage(file, thumbnail);
    if (thumbnail && prepared.size > THUMBNAIL_BYTES) {
        throw new Error('Could not compress this thumbnail to 300 KB. Try a smaller image or another browser.');
    }
    return prepared;
}

async function encodeImage(file: File, thumbnail: boolean): Promise<Blob> {
    if (typeof createImageBitmap !== 'function') return file;
    if (!thumbnail && file.type !== 'image/png' && file.type !== 'image/jpeg') return file;

    let bitmap: ImageBitmap | undefined;
    let canvas: HTMLCanvasElement | undefined;
    try {
        if (!thumbnail && file.type === 'image/png' && !await isStaticPng(file)) return file;
        if (file.type === 'image/jpeg') {
            const header = new DataView(await file.slice(0, 2).arrayBuffer());
            if (header.byteLength < 2 || header.getUint16(0) !== 0xffd8) return file;
        }
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        if (!thumbnail && bitmap.width * bitmap.height > MAX_PIXELS) return file;
        canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) return file;
        const longest = Math.max(bitmap.width, bitmap.height);
        const sizes = thumbnail ? [1280, 1024, 800, 640] : [longest];
        for (const size of sizes) {
            const scale = Math.min(1, size / longest);
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            context.imageSmoothingQuality = 'high';
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            for (const quality of thumbnail ? [0.86, 0.76] : [WEBP_QUALITY]) {
                const webp = await new Promise<Blob | null>(resolve =>
                    canvas!.toBlob(resolve, 'image/webp', quality)
                );
                if (!webp?.size || webp.type !== 'image/webp') return file;
                if (thumbnail && webp.size > THUMBNAIL_BYTES) continue;
                return webp.size < file.size ? webp : file;
            }
        }
    } catch {
        // Some browsers cannot decode or encode every supported input.
    } finally {
        bitmap?.close();
        if (canvas) canvas.width = canvas.height = 0;
    }
    return file;
}

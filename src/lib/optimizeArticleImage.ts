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

export async function optimizeArticleImage(file: File): Promise<Blob> {
    if (typeof createImageBitmap !== 'function') return file;
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') return file;

    let bitmap: ImageBitmap | undefined;
    let canvas: HTMLCanvasElement | undefined;
    try {
        if (file.type === 'image/png' && !await isStaticPng(file)) return file;
        if (file.type === 'image/jpeg') {
            const header = new DataView(await file.slice(0, 2).arrayBuffer());
            if (header.byteLength < 2 || header.getUint16(0) !== 0xffd8) return file;
        }
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        if (bitmap.width * bitmap.height > MAX_PIXELS) return file;
        canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) return file;
        context.drawImage(bitmap, 0, 0);
        const webp = await new Promise<Blob | null>(resolve =>
            canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY)
        );
        if (webp?.type === 'image/webp' && webp.size > 0 && webp.size < file.size) return webp;
    } catch {
        // Some browsers cannot decode or encode every supported input.
    } finally {
        bitmap?.close();
        if (canvas) canvas.width = canvas.height = 0;
    }
    return file;
}

import { useEffect, useId, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { optimizeArticleImage } from '@/lib/optimizeArticleImage';
import { http } from '@/services/api/http';
import { AdminButton } from './AdminFormElements';

const MAX_BYTES = 8 * 1024 * 1024;
const FORMATS = ['image/png', 'image/jpeg', 'image/webp'];
export type UploadedArticleImage = { url: string; width?: number; height?: number; alt: string };

function attr(text: string) {
    return text.replace(/[&"<>]/g, x => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[x]!);
}

export function articleImageHtml({ url, alt }: UploadedArticleImage) {
    return `<img src="${attr(url)}" alt="${attr(alt)}" loading="lazy">`;
}

export function AdminArticleImageUpload({ label, onUploaded, thumbnail = false, onRemove }: {
    thumbnail?: boolean;
    onRemove?: () => void;
    label: string;
    onUploaded: (image: UploadedArticleImage) => boolean;
}) {
    const id = useId();
    const picker = useRef<HTMLInputElement>(null);
    const busyRef = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const [open, setOpen] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [alt, setAlt] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [result, setResult] = useState<UploadedArticleImage | null>(null);

    function choose(next: File | undefined) {
        if (!next || busyRef.current) return;
        setResult(null);
        setMessage('');
        if (!FORMATS.includes(next.type) || next.size === 0 || next.size > MAX_BYTES) {
            setFile(null);
            setMessage('Choose a PNG, JPEG or WebP image up to 8 MB.');
            return;
        }
        setFile(next);
    }

    async function upload() {
        if (!file || busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        setMessage('');
        let image: UploadedArticleImage | undefined;
        try {
            const prepared = await optimizeArticleImage(file, thumbnail);
            if (!mounted.current) return;
            const body = new FormData();
            // The server verifies MIME and bytes; strip the local filename here too.
            body.append('image', prepared, 'article-image');
            const response = await http.postForm<Omit<UploadedArticleImage, 'alt'>>('/admin/article-images', body);
            if (!mounted.current) return;
            image = { ...response, alt: alt.trim() };
            setResult(image);
            setFile(null);
            if (onUploaded(image)) {
                setOpen(false);
                setAlt('');
                const saved = Math.floor((1 - prepared.size / file.size) * 100);
                if (thumbnail) {
                    setMessage(`Thumbnail added. ${Math.ceil(prepared.size / 1024)} KB${saved ? ' (' + saved + '% smaller)' : ''}.`);
                } else setMessage(prepared === file || saved < 1 ? 'Image added.' : `Image added. WebP saved ${saved}%.`);
            } else {
                setMessage('Uploaded. Copy the image HTML and paste it between elements.');
            }
        } catch (error) {
            if (mounted.current) setMessage(image
                ? 'Uploaded. Copy the image HTML to insert it without uploading again.'
                : error instanceof Error ? error.message : 'Could not upload this image.');
        } finally {
            busyRef.current = false;
            if (mounted.current) setBusy(false);
        }
    }

    async function copy(text: string) {
        try {
            await navigator.clipboard.writeText(text);
            setMessage('Copied.');
        } catch {
            setMessage('Clipboard unavailable. Copy the link or HTML below.');
        }
    }

    return (
        <div className="space-y-2">
            <AdminButton type="button" variant="secondary" onClick={() => {
                if (busyRef.current) return;
                if (!open) { setMessage(''); setResult(null); }
                setOpen(!open);
            }} disabled={busy} aria-expanded={open} aria-controls={id}>
                {open ? <X className="w-4 h-4" /> : <Upload className="w-4 h-4" />} {open ? 'Close upload' : label}
            </AdminButton>
            {onRemove && !open && (
                <button type="button" disabled={busy} className="block text-sm underline text-[var(--text-secondary)]"
                    onClick={() => {
                        onRemove();
                        setMessage('Thumbnail removed from this post. The hosted file is still available.');
                    }}>
                    Remove thumbnail
                </button>
            )}
            {open && <div id={id} className="space-y-3 rounded-lg border border-[var(--divider)] bg-[var(--bg-elev-1)] p-3">
                <input ref={picker} type="file" accept={FORMATS.join(',')} hidden onChange={e => {
                    choose(e.currentTarget.files?.[0]);
                    e.currentTarget.value = '';
                }} />
                <button type="button" disabled={busy}
                    className="w-full rounded-lg border border-dashed border-[var(--divider)] px-3 py-3 text-sm text-[var(--text-primary)] focus-visible:outline focus-visible:outline-[var(--brand)]"
                    onClick={() => picker.current?.click()}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => {
                        e.preventDefault();
                        if (e.dataTransfer.files.length > 1) { setMessage('Upload one image at a time.'); return; }
                        choose(e.dataTransfer.files[0]);
                    }}>
                    {file ? file.name : 'Choose or drop an image'}
                </button>
                <div className="space-y-1">
                    <label className="text-xs text-[var(--text-secondary)]" htmlFor={id + '-alt'}>Alt text (optional)</label>
                    <input id={id + '-alt'} className="w-full rounded-md border border-[var(--divider)] bg-[var(--bg-surface)] px-2 py-1.5 text-sm text-[var(--text-primary)]"
                        value={alt} disabled={busy} maxLength={200} onChange={e => setAlt(e.target.value)} />
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                    PNG, JPEG or WebP up to 8 MB. {thumbnail
                        ? 'Thumbnails are optimized to 300 KB or less. Animated images may become still covers.'
                        : 'Your browser uses WebP when it saves space.'}
                </p>
                <p className="text-sm text-[var(--text-primary)]">
                    <strong>Uploads are public.</strong> Anyone with the link can view this image immediately, even if the article is a draft.
                </p>
                <AdminButton type="button" disabled={!file || busy} onClick={() => void upload()}>
                    {busy ? 'Processing image…' : 'Upload image'}
                </AdminButton>
                {result && <div className="space-y-2">
                    <a className="text-sm underline" href={result.url} target="_blank" rel="noreferrer">Open hosted image</a>
                    <div className="flex flex-wrap gap-2">
                        <AdminButton variant="secondary" type="button" onClick={() => void copy(result.url)}>Copy URL</AdminButton>
                        <AdminButton variant="secondary" type="button" onClick={() => void copy(articleImageHtml(result))}>Copy image HTML</AdminButton>
                    </div>
                    <textarea aria-label="Hosted image HTML" className="w-full rounded border border-[var(--divider)] bg-[var(--bg-surface)] p-2 text-xs" readOnly value={articleImageHtml(result)} />
                </div>}
            </div>}
            {!!message && <p role="status" className="text-sm break-words text-[var(--text-secondary)]">{message}</p>}
        </div>
    );
}

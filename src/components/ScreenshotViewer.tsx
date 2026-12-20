import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import './ScreenshotViewer.css';

type Props = {
  name: string;
  images: { src: string; alt?: string }[];
  index: number;
  onSelect: (index: number) => void;
  onClose: () => void;
};

export default function ScreenshotViewer({ name, images, index, onSelect, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const origin = useRef<[number, number]>();
  const [failed, setFailed] = useState<string>();
  const { src, alt } = images[index];
  const move = (step: number) => {
    if (images[index + step]) onSelect(index + step);
  };

  useLayoutEffect(() => {
    const el = dialog.current!;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  // Keep strip and editor layout rules out of the full-screen dialog.
  return createPortal(
    <dialog className="shot-viewer" ref={dialog} aria-label={name + ' screenshots'}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}>
      <div><strong>{name}</strong>
        <button type="button" onClick={onClose} aria-label="Close screenshots"><X /></button>
      </div>
      <div className="shot-canvas" onPointerDown={e => {
        origin.current = e.isPrimary ? [e.clientX, e.clientY] : undefined;
        if (e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerCancel={() => { origin.current = undefined; }} onPointerUp={e => {
        if (!origin.current) return;
        const dx = e.clientX - origin.current[0];
        const dy = e.clientY - origin.current[1];
        origin.current = undefined;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3) move(dx < 0 ? 1 : -1);
      }}>
        {failed === src
          ? <button type="button" onClick={() => {
              dialog.current?.querySelector('button')?.focus();
              setFailed(undefined);
            }}>Retry screenshot</button>
          : <img key={src} src={src} draggable={false} alt={alt || name + ' screenshot ' + (index + 1)}
              onError={() => setFailed(src)} />}
      </div>
      <div>
        <button type="button" aria-disabled={!index} aria-label="Previous screenshot" onClick={() => move(-1)}><ChevronLeft /></button>
        <span aria-live="polite" aria-atomic="true">{index + 1} / {images.length}</span>
        <button type="button" aria-disabled={index === images.length - 1} aria-label="Next screenshot" onClick={() => move(1)}><ChevronRight /></button>
      </div>
    </dialog>,
    document.body,
  );
}

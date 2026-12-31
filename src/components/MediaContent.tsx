import { useEffect, useRef, useState } from 'react';
import { CornersIn, CornersOut, FileAudio, FileImage, FileVideo, X } from '../icons';
import type { MediaRef } from '../../shared/types';
import { mediaUrl } from '../lib/api';

export function MediaContent({ media, answer = false }: { media: MediaRef; answer?: boolean }) {
  const label = answer ? 'Медиа правильного ответа' : 'Медиа вопроса';
  const title = media.title || label;
  const source = mediaUrl(media.src);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const lightboxRef = useRef<HTMLDivElement | null>(null);

  const closeLightbox = () => {
    if (document.fullscreenElement) {
      try { void document.exitFullscreen(); } catch { /* Ignore fullscreen errors. */ }
    }
    setLightboxOpen(false);
  };

  useEffect(() => {
    if (!lightboxOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const node = lightboxRef.current;
    if (node && node.requestFullscreen && !document.fullscreenElement) {
      try {
        void node.requestFullscreen().catch(() => { /* CSS-фуллскрин работает и без нативного API. */ });
      } catch { /* Некоторые ТВ-браузеры не поддерживают Fullscreen API. */ }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (document.fullscreenElement && document.fullscreenElement === lightboxRef.current) {
        try { void document.exitFullscreen(); } catch { /* Ignore. */ }
      }
    };
  }, [lightboxOpen]);

  return (
    <figure className={`game-media media-${media.kind}`}>
      <figcaption>{media.kind === 'image' ? <FileImage /> : media.kind === 'audio' ? <FileAudio /> : <FileVideo />}{title}</figcaption>
      {media.kind === 'image' && (
        <div className="media-image-frame">
          <img
            src={source}
            alt={title}
            aria-label={label}
            onClick={() => setLightboxOpen(true)}
            title="Нажмите, чтобы открыть на весь экран"
          />
          <button type="button" className="media-expand-button" onClick={() => setLightboxOpen(true)} aria-label={`Развернуть изображение «${title}» на весь экран`}>
            <CornersOut /><span>На весь экран</span>
          </button>
        </div>
      )}
      {media.kind === 'audio' && <audio src={source} controls preload="metadata" aria-label={label}>Ваш браузер не поддерживает аудио.</audio>}
      {media.kind === 'video' && <video src={source} controls playsInline preload="metadata" aria-label={label}>Ваш браузер не поддерживает видео.</video>}
      {lightboxOpen && media.kind === 'image' && (
        <div
          ref={lightboxRef}
          className="media-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(event) => { if (event.target === event.currentTarget) closeLightbox(); }}
        >
          <div className="media-lightbox-top">
            <span>{title}</span>
            <button type="button" onClick={closeLightbox} aria-label="Свернуть изображение">
              <CornersIn /><span>Свернуть</span><X />
            </button>
          </div>
          <img src={source} alt={title} onClick={(event) => event.stopPropagation()} />
          <p className="media-lightbox-hint">Esc или клик по фону — закрыть</p>
        </div>
      )}
    </figure>
  );
}

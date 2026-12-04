import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MediaItem } from '../../types/media';
import { formatBytes, formatDateTime } from '../../utils/format';

interface LightboxProps {
  items: MediaItem[];
  currentIndex: number;
  onClose: () => void;
  onChangeIndex: (newIndex: number) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
}

export function Lightbox({ items, currentIndex, onClose, onChangeIndex }: LightboxProps) {
  const item = items[currentIndex];
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [imageFallback, setImageFallback] = useState(false);
  const [isMobile] = useState<boolean>(() => detectMobileDevice());
  const [videoPlayerMode, setVideoPlayerMode] = useState<'native' | 'drive'>(() =>
    detectMobileDevice() ? 'native' : 'drive'
  );
  const [nativeSrcStep, setNativeSrcStep] = useState<0 | 1>(0);
  const [videoAspectRatio, setVideoAspectRatio] = useState<number>(() =>
    item?.width && item?.height ? item.width / item.height : 16 / 9
  );

  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < items.length - 1;

  // Al cambiar de archivo, reiniciar el modo de reproducción óptimo (nativo en móvil, Drive en PC)
  useEffect(() => {
    if (!item || item.mediaType !== 'video') return;
    setVideoPlayerMode(isMobile ? 'native' : 'drive');
    setNativeSrcStep(0);

    if (item.width && item.height && item.width > 0 && item.height > 0) {
      setVideoAspectRatio(item.width / item.height);
      return;
    }

    setVideoAspectRatio(16 / 9);
    if (!item.thumbnailUrl || item.thumbnailUrl.startsWith('blob:')) return;

    let active = true;
    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      if (!active) return;
      if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setVideoAspectRatio(probe.naturalWidth / probe.naturalHeight);
      }
    };
    probe.src = item.thumbnailUrl;
    return () => {
      active = false;
    };
  }, [isMobile, item]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const goPrev = useCallback(() => {
    if (hasPrev) {
      resetZoom();
      setImageFallback(false);
      onChangeIndex(currentIndex - 1);
    }
  }, [currentIndex, hasPrev, onChangeIndex, resetZoom]);

  const goNext = useCallback(() => {
    if (hasNext) {
      resetZoom();
      setImageFallback(false);
      onChangeIndex(currentIndex + 1);
    }
  }, [currentIndex, hasNext, onChangeIndex, resetZoom]);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.5).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => {
      const next = Math.max(MIN_ZOOM, Number((z - 0.5).toFixed(2)));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const toggleDoubleClickZoom = () => {
    if (item?.mediaType !== 'image') return;
    if (zoom > 1) {
      resetZoom();
    } else {
      setZoom(2.2);
    }
  };

  // Navegación con teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === '+' || e.key === '=') handleZoomIn();
      else if (e.key === '-') handleZoomOut();
      else if (e.key === '0') resetZoom();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goNext, goPrev, handleZoomIn, handleZoomOut, onClose, resetZoom]);

  // Bloquear scroll de fondo mientras el lightbox está abierto
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Precargar imagen anterior y siguiente para navegación instantánea
  useEffect(() => {
    [items[currentIndex - 1], items[currentIndex + 1]].forEach((neighbor) => {
      if (neighbor && neighbor.mediaType === 'image' && neighbor.fullImageUrl) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = neighbor.fullImageUrl;
      }
    });
  }, [currentIndex, items]);

  if (!item) return null;

  const isLocalDemoVideo =
    item.mediaType === 'video' &&
    (item.previewUrl.startsWith('blob:') || item.previewUrl.startsWith('data:'));

  const resolvedImageSrc =
    !imageFallback || item.driveFileId.startsWith('demo-')
      ? item.fullImageUrl
      : `https://lh3.googleusercontent.com/d/${encodeURIComponent(item.driveFileId)}=w2048`;

  // Gestos táctiles (swipe horizontal en móvil cuando zoom == 1)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1 || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (zoom > 1 || !touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  // Arrastre para desplazar imagen cuando está con zoom
  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1 || item.mediaType !== 'image') return;
    setIsDraggingPan(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingPan || zoom <= 1) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setIsDraggingPan(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (item.mediaType !== 'image') return;
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  const isVideo = item.mediaType === 'video';

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col text-white ${
        isVideo ? 'bg-black' : 'bg-stone-950/95 backdrop-blur-md'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Visor de galería"
    >
      {/* Barra superior */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 text-xs text-white/75">
          <span className="rounded-full bg-white/10 px-2.5 py-1 font-medium text-white">
            {currentIndex + 1} / {items.length}
          </span>
          <span className="hidden max-w-xs truncate sm:inline">{item.fileName}</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {!isVideo && (
            <>
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= MIN_ZOOM}
                title="Alejar (-)"
                aria-label="Alejar"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-35"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= MAX_ZOOM}
                title="Acercar (+)"
                aria-label="Acercar"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-35"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  title="Restablecer zoom (0)"
                  aria-label="Restablecer zoom"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </>
          )}

          <a
            href={item.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            download={item.fileName}
            title="Descargar archivo original"
            aria-label="Descargar archivo original"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
          </a>

          {item.webViewLink && item.webViewLink !== '#' && (
            <a
              href={item.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir en Google Drive"
              aria-label="Abrir en Google Drive"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Cerrar (Esc)"
            aria-label="Cerrar visor"
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Área principal del medio */}
      <div
        className={`relative flex min-h-0 flex-1 items-center justify-center px-2 py-2 sm:px-14 ${
          isVideo ? '' : 'overflow-hidden'
        }`}
        onTouchStart={!isVideo ? handleTouchStart : undefined}
        onTouchEnd={!isVideo ? handleTouchEnd : undefined}
        onWheel={!isVideo ? handleWheel : undefined}
      >
        {/* Flecha anterior */}
        {hasPrev && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Anterior"
            className="absolute left-3 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/25 sm:flex"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {/* Contenido: Imagen con zoom o Video */}
        {isVideo ? (
          <div className="flex w-full max-w-4xl flex-col items-center justify-center gap-3">
            {isLocalDemoVideo ? (
              <video
                key={item.driveFileId}
                src={item.previewUrl}
                controls
                playsInline
                preload="metadata"
                className="block max-h-[70vh] w-auto max-w-full bg-black"
              />
            ) : videoPlayerMode === 'native' ? (
              <video
                key={`${item.driveFileId}-native-${nativeSrcStep}`}
                src={
                  nativeSrcStep === 0
                    ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
                        item.driveFileId
                      )}&export=download&confirm=t`
                    : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
                        item.driveFileId
                      )}`
                }
                poster={item.thumbnailUrl}
                controls
                playsInline
                preload="metadata"
                onError={() => {
                  if (nativeSrcStep === 0) {
                    setNativeSrcStep(1);
                  } else {
                    setVideoPlayerMode('drive');
                  }
                }}
                className="block max-h-[68dvh] w-auto max-w-full bg-black"
              />
            ) : (
              <div
                className="mx-auto max-w-4xl bg-black"
                style={{
                  aspectRatio: String(videoAspectRatio),
                  width: `min(100%, calc(68vh * ${videoAspectRatio}))`,
                }}
              >
                <iframe
                  key={item.driveFileId}
                  src={item.previewUrl}
                  title={item.fileName}
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="no-referrer-when-downgrade"
                  className="block h-full w-full border-0 bg-black"
                />
              </div>
            )}

            {!isLocalDemoVideo && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNativeSrcStep(0);
                    setVideoPlayerMode((prev) => (prev === 'native' ? 'drive' : 'native'));
                  }}
                  className="rounded-full bg-white/10 px-3.5 py-1.5 text-[11px] font-medium text-white/80 transition hover:bg-white/20"
                >
                  {videoPlayerMode === 'native'
                    ? 'Usar reproductor de Drive'
                    : 'Usar reproductor nativo'}
                </button>

                {item.webViewLink && item.webViewLink !== '#' && (
                  <a
                    href={item.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-[11px] font-medium text-white/85 transition hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir en Drive
                  </a>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            onDoubleClick={toggleDoubleClickZoom}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className={`flex h-full w-full items-center justify-center select-none ${
              zoom > 1 ? (isDraggingPan ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
            }`}
          >
            <img
              src={resolvedImageSrc}
              alt={item.description || item.fileName}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setImageFallback(true)}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: isDraggingPan ? 'none' : 'transform 200ms ease-out',
              }}
              className="max-h-[78vh] max-w-full rounded-lg object-contain shadow-2xl"
            />
          </div>
        )}

        {/* Flecha siguiente */}
        {hasNext && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Siguiente"
            className="absolute right-3 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/25 sm:flex"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Pie con metadatos y navegación móvil */}
      <div className="border-t border-white/10 bg-black/40 px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
              <span className="font-medium text-white">
                {item.guestName || 'Invitado del evento'}
              </span>
              <span className="text-white/35">•</span>
              <span className="text-xs text-white/65">{formatDateTime(item.uploadedAt)}</span>
              <span className="text-white/35">•</span>
              <span className="text-xs text-white/65">{formatBytes(item.size)}</span>
            </div>
            {item.description && (
              <p className="mt-1 text-xs leading-relaxed text-white/80 sm:text-sm">
                {item.description}
              </p>
            )}
          </div>

          {/* Controles táctiles rápidos para móvil */}
          <div className="flex items-center justify-end gap-2 sm:hidden">
            <button
              type="button"
              onClick={goPrev}
              disabled={!hasPrev}
              className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-35"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={!hasNext}
              className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-35"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Film, ImageOff, Play } from 'lucide-react';
import type { MediaItem } from '../../types/media';
import { formatShortDate } from '../../utils/format';

interface MediaCardProps {
  item: MediaItem;
  onSelect: (item: MediaItem) => void;
}

export function MediaCard({ item, onSelect }: MediaCardProps) {
  const [loaded, setLoaded] = useState(false);
  const [fallbackStep, setFallbackStep] = useState(0);

  // URL de respaldo si Drive tarda en generar la miniatura principal
  const imageSrc =
    fallbackStep === 0
      ? item.thumbnailUrl
      : fallbackStep === 1 && !item.driveFileId.startsWith('demo-')
      ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(item.driveFileId)}=w800`
      : '';

  const isLocalDemoVideo =
    item.mediaType === 'video' &&
    (item.thumbnailUrl.startsWith('blob:') || item.thumbnailUrl.startsWith('data:'));

  const handleImageError = () => {
    if (fallbackStep < 2) {
      setFallbackStep((prev) => prev + 1);
    }
    setLoaded(true);
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group relative block w-full overflow-hidden rounded-2xl bg-stone-100 text-left focus:outline-none focus:ring-2 focus:ring-ink focus:ring-offset-2 focus:ring-offset-canvas"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-stone-100">
        {!loaded && <div className="skeleton-shimmer absolute inset-0" />}

        {isLocalDemoVideo ? (
          <video
            src={item.thumbnailUrl}
            muted
            playsInline
            preload="metadata"
            onLoadedData={() => setLoaded(true)}
            className={`h-full w-full object-cover transition duration-500 group-hover:scale-[1.03] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : imageSrc ? (
          <img
            src={imageSrc}
            alt={item.description || item.fileName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={handleImageError}
            className={`h-full w-full object-cover transition duration-500 group-hover:scale-[1.03] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-stone-200/70 p-4 text-center text-ink-muted">
            {item.mediaType === 'video' ? (
              <>
                <Film className="h-8 w-8 opacity-70" strokeWidth={1.5} />
                <span className="text-xs font-medium">Video listo para reproducir</span>
              </>
            ) : (
              <>
                <ImageOff className="h-7 w-7 opacity-60" strokeWidth={1.5} />
                <span className="max-w-full truncate text-[11px]">{item.fileName}</span>
              </>
            )}
          </div>
        )}

        {/* Indicador de video */}
        {item.mediaType === 'video' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm transition duration-300 group-hover:scale-110 group-hover:bg-black/75">
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            </span>
          </div>
        )}

        {/* Gradiente editorial sutil con autor y fecha */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent p-3.5 pt-10 opacity-100 transition-opacity duration-300 sm:opacity-0 sm:group-hover:opacity-100">
          <p className="truncate text-xs font-medium text-white">
            {item.guestName || 'Invitado del evento'}
          </p>
          {item.description ? (
            <p className="mt-0.5 line-clamp-1 text-[11px] text-white/80">{item.description}</p>
          ) : (
            <p className="mt-0.5 text-[10px] text-white/75">{formatShortDate(item.uploadedAt)}</p>
          )}
        </div>
      </div>
    </button>
  );
}

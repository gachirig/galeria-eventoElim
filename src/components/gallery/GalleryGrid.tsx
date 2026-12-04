import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, Loader2, RefreshCw } from 'lucide-react';
import type { MediaItem } from '../../types/media';
import { MediaCard } from './MediaCard';

interface GalleryGridProps {
  items: MediaItem[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  uploadButtonText?: string;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSelectMedia: (item: MediaItem) => void;
  onOpenUpload: () => void;
}

type MediaFilter = 'all' | 'image' | 'video';

export function GalleryGrid({
  items,
  total,
  hasMore,
  loading,
  loadingMore,
  error,
  uploadButtonText = 'Subir fotos y videos',
  onRefresh,
  onLoadMore,
  onSelectMedia,
  onOpenUpload,
}: GalleryGridProps) {
  const [filter, setFilter] = useState<MediaFilter>('all');
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((item) => item.mediaType === filter);
  }, [filter, items]);

  const counts = useMemo(() => {
    const photos = items.filter((i) => i.mediaType === 'image').length;
    const videos = items.filter((i) => i.mediaType === 'video').length;
    return { photos, videos };
  }, [items]);

  // Carga progresiva automática al acercarse al final de la galería
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, onLoadMore]);

  if (loading && items.length === 0) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="skeleton-shimmer aspect-[4/5] w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-event bg-event-surface p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-event-display text-2xl font-medium text-event-main">
          No pudimos cargar el álbum
        </h3>
        <p className="mt-2 text-sm text-event-muted">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="btn-event-primary mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition"
        >
          <RefreshCw className="h-4 w-4" />
          Reintentar
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-event bg-event-surface px-6 py-14 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-event-subtle text-event-main">
          <Camera className="h-6 w-6" strokeWidth={1.6} />
        </div>
        <h3 className="mt-5 font-event-display text-3xl font-medium text-event-main">
          Sé el primero en compartir
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-event-muted">
          Aún no hay fotos ni videos en la galería. Sube tus primeros recuerdos en calidad original
          sin crear cuenta.
        </p>
        <button
          type="button"
          onClick={onOpenUpload}
          className="btn-event-primary mt-7 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium shadow-sm transition"
        >
          {uploadButtonText}
        </button>
      </div>
    );
  }

  return (
    <section aria-label="Galería de fotos y videos" className="space-y-6">
      {/* Barra de filtros y refresco */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-event bg-event-surface p-1">
          {(
            [
              { key: 'all', label: `Todos (${total})` },
              { key: 'image', label: `Fotos (${counts.photos})` },
              { key: 'video', label: `Videos (${counts.videos})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition sm:px-4 ${
                filter === tab.key
                  ? 'btn-event-primary shadow-sm'
                  : 'text-event-muted hover:text-event-main'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-full border border-event bg-event-surface px-3.5 py-1.5 text-xs font-medium text-event-muted transition hover:text-event-main disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Error no bloqueante si ya había fotos cargadas */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="font-semibold underline underline-offset-2"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Cuadrícula editorial uniforme y simétrica (2 cols móvil, 3 tablet, 4 desktop) */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-event bg-event-surface py-12 text-center text-sm text-event-muted">
          No hay {filter === 'video' ? 'videos' : 'fotos'} en los elementos cargados hasta ahora.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filteredItems.map((item) => (
            <MediaCard key={item.driveFileId} item={item} onSelect={onSelectMedia} />
          ))}
        </div>
      )}

      {/* Carga progresiva */}
      {hasMore && (
        <div ref={sentinelRef} className="flex justify-center pt-4">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 rounded-full border border-event bg-event-surface px-6 py-2.5 text-sm font-medium text-event-main transition hover:opacity-85 disabled:opacity-60"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando más recuerdos...
              </>
            ) : (
              'Cargar más recuerdos'
            )}
          </button>
        </div>
      )}
    </section>
  );
}

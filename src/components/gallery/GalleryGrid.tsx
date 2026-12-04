import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  Calendar,
  Camera,
  FolderOpen,
  Loader2,
  RefreshCw,
  User,
} from 'lucide-react';
import type { MediaItem } from '../../types/media';
import { AlbumCard, type GalleryAlbum } from './AlbumCard';
import { MediaCard } from './MediaCard';

interface GalleryGridProps {
  items: MediaItem[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  eventTitle?: string;
  uploadButtonText?: string;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSelectMedia: (item: MediaItem, visibleItems: MediaItem[]) => void;
  onOpenUpload: () => void;
}

type GalleryTab = 'all' | 'image' | 'video' | 'albums';
type AlbumGroupBy = 'guest' | 'event';
type GallerySortBy =
  | 'date-desc'
  | 'date-asc'
  | 'name-asc'
  | 'name-desc'
  | 'event-asc'
  | 'event-desc';

const SORT_OPTIONS: { value: GallerySortBy; label: string }[] = [
  { value: 'date-desc', label: 'Fecha: más recientes' },
  { value: 'date-asc', label: 'Fecha: más antiguas' },
  { value: 'name-asc', label: 'Nombre de archivo (A → Z)' },
  { value: 'name-desc', label: 'Nombre de archivo (Z → A)' },
  { value: 'event-asc', label: 'Nombre de evento / invitado (A → Z)' },
  { value: 'event-desc', label: 'Nombre de evento / invitado (Z → A)' },
];

function formatAlbumDay(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Determina el nombre de evento/momento para agrupar o ordenar:
 * - Si el invitado escribió una etiqueta/descripción corta (<= 48 caracteres), se usa como momento/evento.
 * - Si no, se agrupa por el título del evento + fecha del día (útil cuando la galería cubre varios días/eventos).
 */
function resolveEventLabel(item: MediaItem, defaultEventTitle: string): string {
  const desc = item.description.trim();
  if (desc && desc.length <= 48 && !desc.includes('\n')) {
    return desc;
  }
  const day = formatAlbumDay(item.uploadedAt);
  const baseTitle = defaultEventTitle.trim() || 'Álbum del Evento';
  return `${baseTitle} · ${day}`;
}

function sortMediaItems(
  list: MediaItem[],
  sortBy: GallerySortBy,
  defaultEventTitle: string
): MediaItem[] {
  const copy = [...list];
  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

  copy.sort((a, b) => {
    switch (sortBy) {
      case 'date-asc':
        return new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
      case 'date-desc':
        return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
      case 'name-asc':
        return collator.compare(a.fileName, b.fileName);
      case 'name-desc':
        return collator.compare(b.fileName, a.fileName);
      case 'event-asc': {
        const keyA = a.guestName.trim() || resolveEventLabel(a, defaultEventTitle);
        const keyB = b.guestName.trim() || resolveEventLabel(b, defaultEventTitle);
        const cmp = collator.compare(keyA, keyB);
        return cmp !== 0
          ? cmp
          : new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
      }
      case 'event-desc': {
        const keyA = a.guestName.trim() || resolveEventLabel(a, defaultEventTitle);
        const keyB = b.guestName.trim() || resolveEventLabel(b, defaultEventTitle);
        const cmp = collator.compare(keyB, keyA);
        return cmp !== 0
          ? cmp
          : new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
      }
    }
  });

  return copy;
}

export function GalleryGrid({
  items,
  total,
  hasMore,
  loading,
  loadingMore,
  error,
  eventTitle = 'Álbum del Evento',
  uploadButtonText = 'Subir fotos y videos',
  onRefresh,
  onLoadMore,
  onSelectMedia,
  onOpenUpload,
}: GalleryGridProps) {
  const [activeTab, setActiveTab] = useState<GalleryTab>('all');
  const [albumGroupBy, setAlbumGroupBy] = useState<AlbumGroupBy>('guest');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<GallerySortBy>('date-desc');
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const counts = useMemo(() => {
    const photos = items.filter((i) => i.mediaType === 'image').length;
    const videos = items.filter((i) => i.mediaType === 'video').length;
    return { photos, videos };
  }, [items]);

  // Construcción de álbumes agrupados por invitado o por evento/momento
  const albums = useMemo<GalleryAlbum[]>(() => {
    const map = new Map<string, { title: string; items: MediaItem[] }>();

    for (const item of items) {
      const title =
        albumGroupBy === 'guest'
          ? item.guestName.trim() || 'Invitados sin nombre'
          : resolveEventLabel(item, eventTitle);

      const key = `${albumGroupBy}:${title.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(key, { title, items: [item] });
      }
    }

    const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
    const built: GalleryAlbum[] = [];

    map.forEach((entry, key) => {
      const sortedInner = sortMediaItems(entry.items, sortBy, eventTitle);
      let photoCount = 0;
      let videoCount = 0;
      let latestTime = 0;
      let latestDate = entry.items[0]?.uploadedAt || '';
      let earliestTime = Number.POSITIVE_INFINITY;
      let earliestDate = latestDate;

      for (const media of entry.items) {
        if (media.mediaType === 'video') videoCount++;
        else photoCount++;
        const ts = new Date(media.uploadedAt).getTime() || 0;
        if (ts >= latestTime) {
          latestTime = ts;
          latestDate = media.uploadedAt;
        }
        if (ts <= earliestTime) {
          earliestTime = ts;
          earliestDate = media.uploadedAt;
        }
      }

      built.push({
        id: key,
        title: entry.title,
        kind: albumGroupBy,
        items: sortedInner,
        photoCount,
        videoCount,
        latestDate,
        earliestDate,
      });
    });

    // Ordenar la lista de álbumes coherentemente con el selector de orden
    built.sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':
          return new Date(a.earliestDate).getTime() - new Date(b.earliestDate).getTime();
        case 'date-desc':
          return new Date(b.latestDate).getTime() - new Date(a.latestDate).getTime();
        case 'name-asc':
        case 'event-asc':
          return collator.compare(a.title, b.title);
        case 'name-desc':
        case 'event-desc':
          return collator.compare(b.title, a.title);
      }
    });

    return built;
  }, [albumGroupBy, eventTitle, items, sortBy]);

  const activeAlbum = useMemo(
    () => (selectedAlbumId ? albums.find((a) => a.id === selectedAlbumId) || null : null),
    [albums, selectedAlbumId]
  );

  // Elementos visibles ordenados para Todos / Fotos / Videos
  const sortedVisibleItems = useMemo(() => {
    const base =
      activeTab === 'image'
        ? items.filter((item) => item.mediaType === 'image')
        : activeTab === 'video'
        ? items.filter((item) => item.mediaType === 'video')
        : items;

    return sortMediaItems(base, sortBy, eventTitle);
  }, [activeTab, eventTitle, items, sortBy]);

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

  const handleSwitchTab = (tab: GalleryTab) => {
    setActiveTab(tab);
    if (tab !== 'albums') {
      setSelectedAlbumId(null);
    }
  };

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
    <section aria-label="Galería de fotos y videos" className="space-y-5">
      {/* Barra superior: pestañas (Todos, Fotos, Videos, Álbumes) + Ordenamiento + Actualizar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {/* Pestañas de vista */}
        <div className="no-scrollbar flex max-w-full items-center overflow-x-auto">
          <div className="inline-flex shrink-0 rounded-full border border-event bg-event-surface p-1 shadow-sm">
            {(
              [
                { key: 'all', label: `Todos (${total})` },
                { key: 'image', label: `Fotos (${counts.photos})` },
                { key: 'video', label: `Videos (${counts.videos})` },
                { key: 'albums', label: `Álbumes (${albums.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleSwitchTab(tab.key)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition sm:px-4 ${
                  activeTab === tab.key
                    ? 'btn-event-primary shadow-sm'
                    : 'text-event-muted hover:text-event-main'
                }`}
              >
                {tab.key === 'albums' && <FolderOpen className="h-3.5 w-3.5" />}
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Selector de ordenamiento profesional + refresco */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-event-muted" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as GallerySortBy)}
              aria-label="Ordenar galería"
              className="w-full appearance-none rounded-full border border-event bg-event-surface py-1.5 pl-8 pr-7 text-xs font-medium text-event-main shadow-sm transition focus:outline-none sm:w-auto"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Actualizar galería"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-event bg-event-surface px-3.5 py-1.5 text-xs font-medium text-event-muted shadow-sm transition hover:text-event-main disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* Sub-barra de agrupación en la pestaña Álbumes */}
      {activeTab === 'albums' && !activeAlbum && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-event bg-event-surface px-4 py-2.5">
          <span className="text-xs font-medium text-event-muted">Agrupar álbumes por:</span>
          <div className="inline-flex rounded-full border border-event bg-event-subtle p-0.5">
            <button
              type="button"
              onClick={() => {
                setAlbumGroupBy('guest');
                setSelectedAlbumId(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                albumGroupBy === 'guest'
                  ? 'btn-event-primary shadow-sm'
                  : 'text-event-muted hover:text-event-main'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Invitado
            </button>
            <button
              type="button"
              onClick={() => {
                setAlbumGroupBy('event');
                setSelectedAlbumId(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                albumGroupBy === 'event'
                  ? 'btn-event-primary shadow-sm'
                  : 'text-event-muted hover:text-event-main'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Evento / Momento
            </button>
          </div>
        </div>
      )}

      {/* Cabecera cuando el usuario abrió un Álbum específico */}
      {activeTab === 'albums' && activeAlbum && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-event bg-event-surface px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedAlbumId(null)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-event bg-event-subtle px-3 py-1.5 text-xs font-medium text-event-main transition hover:opacity-85"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Álbumes
            </button>
            <div className="min-w-0">
              <h3 className="truncate font-event-display text-xl font-semibold text-event-main sm:text-2xl">
                {activeAlbum.title}
              </h3>
              <p className="text-[11px] text-event-muted">
                {activeAlbum.photoCount}{' '}
                {activeAlbum.photoCount === 1 ? 'foto' : 'fotos'}
                {activeAlbum.videoCount > 0
                  ? ` • ${activeAlbum.videoCount} ${
                      activeAlbum.videoCount === 1 ? 'video' : 'videos'
                    }`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}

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

      {/* Contenido principal: Lista de Álbumes, Contenido de un Álbum o Cuadrícula General */}
      {activeTab === 'albums' && !activeAlbum ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
          {albums.map((album) => (
            <AlbumCard
              key={album.id}
              album={album}
              onOpen={(opened) => setSelectedAlbumId(opened.id)}
            />
          ))}
        </div>
      ) : activeTab === 'albums' && activeAlbum ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {activeAlbum.items.map((item) => (
            <MediaCard
              key={item.driveFileId}
              item={item}
              onSelect={(selected) => onSelectMedia(selected, activeAlbum.items)}
            />
          ))}
        </div>
      ) : sortedVisibleItems.length === 0 ? (
        <div className="rounded-2xl border border-event bg-event-surface py-12 text-center text-sm text-event-muted">
          No hay {activeTab === 'video' ? 'videos' : 'fotos'} en los elementos cargados hasta ahora.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {sortedVisibleItems.map((item) => (
            <MediaCard
              key={item.driveFileId}
              item={item}
              onSelect={(selected) => onSelectMedia(selected, sortedVisibleItems)}
            />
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

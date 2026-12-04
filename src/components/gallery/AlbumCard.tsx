import { Calendar, ChevronRight, Film, Images, User } from 'lucide-react';
import type { MediaItem } from '../../types/media';
import { formatShortDate } from '../../utils/format';

export interface GalleryAlbum {
  id: string;
  title: string;
  kind: 'guest' | 'event';
  items: MediaItem[];
  photoCount: number;
  videoCount: number;
  latestDate: string;
  earliestDate: string;
}

interface AlbumCardProps {
  album: GalleryAlbum;
  onOpen: (album: GalleryAlbum) => void;
}

function AlbumThumb({ item }: { item: MediaItem }) {
  const isLocalDemoVideo =
    item.mediaType === 'video' &&
    (item.thumbnailUrl.startsWith('blob:') || item.thumbnailUrl.startsWith('data:'));

  if (isLocalDemoVideo) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-stone-200 text-stone-500">
        <Film className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src={item.thumbnailUrl}
      alt={item.fileName}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
    />
  );
}

export function AlbumCard({ album, onOpen }: AlbumCardProps) {
  const coverItems = album.items.slice(0, 3);
  const countParts: string[] = [];
  if (album.photoCount > 0) {
    countParts.push(`${album.photoCount} ${album.photoCount === 1 ? 'foto' : 'fotos'}`);
  }
  if (album.videoCount > 0) {
    countParts.push(`${album.videoCount} ${album.videoCount === 1 ? 'video' : 'videos'}`);
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(album)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-event bg-event-surface text-left shadow-sm transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-ink focus:ring-offset-2"
    >
      {/* Collage editorial de portada (1, 2 o 3 miniaturas) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-event-subtle">
        {coverItems.length === 1 ? (
          <AlbumThumb item={coverItems[0]} />
        ) : coverItems.length === 2 ? (
          <div className="grid h-full w-full grid-cols-2 gap-0.5">
            <div className="h-full w-full overflow-hidden">
              <AlbumThumb item={coverItems[0]} />
            </div>
            <div className="h-full w-full overflow-hidden">
              <AlbumThumb item={coverItems[1]} />
            </div>
          </div>
        ) : (
          <div className="grid h-full w-full grid-cols-3 gap-0.5">
            <div className="col-span-2 h-full w-full overflow-hidden">
              <AlbumThumb item={coverItems[0]} />
            </div>
            <div className="grid h-full grid-rows-2 gap-0.5">
              <div className="h-full w-full overflow-hidden">
                <AlbumThumb item={coverItems[1]} />
              </div>
              <div className="relative h-full w-full overflow-hidden">
                <AlbumThumb item={coverItems[2]} />
                {album.items.length > 3 && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-semibold text-white">
                    +{album.items.length - 3}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-sm">
          {album.kind === 'guest' ? (
            <User className="h-3 w-3" />
          ) : (
            <Calendar className="h-3 w-3" />
          )}
          {album.items.length} {album.items.length === 1 ? 'elemento' : 'elementos'}
        </span>
      </div>

      {/* Información del álbum */}
      <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
        <div className="min-w-0">
          <h3 className="truncate font-event-display text-lg font-semibold tracking-tight text-event-main sm:text-xl">
            {album.title}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-event-muted">
            <span className="inline-flex items-center gap-1">
              <Images className="h-3 w-3" />
              {countParts.join(' • ')}
            </span>
            <span className="opacity-40">•</span>
            <span className="text-event-subtle">{formatShortDate(album.latestDate)}</span>
          </div>
        </div>

        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-event bg-event-subtle text-event-muted transition group-hover:translate-x-0.5 group-hover:text-event-main">
          <ChevronRight className="h-4 w-4" />
        </span>
      </div>
    </button>
  );
}

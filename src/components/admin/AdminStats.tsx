import { Film, HardDrive, Image, Users } from 'lucide-react';
import type { AdminStats as AdminStatsType } from '../../types/media';
import { formatBytes } from '../../utils/format';

interface AdminStatsProps {
  stats: AdminStatsType;
}

export function AdminStats({ stats }: AdminStatsProps) {
  const cards = [
    {
      label: 'Total de archivos',
      value: String(stats.totalFiles),
      sublabel: `${stats.totalPhotos} fotos • ${stats.totalVideos} videos`,
      icon: Image,
    },
    {
      label: 'Almacenamiento',
      value: formatBytes(stats.totalSizeBytes),
      sublabel: 'Calidad original',
      icon: HardDrive,
    },
    {
      label: 'Invitados únicos',
      value: String(stats.uniqueGuests),
      sublabel: 'Con nombre o modelo',
      icon: Users,
    },
    {
      label: 'Videos subidos',
      value: String(stats.totalVideos),
      sublabel:
        stats.totalFiles > 0
          ? `${Math.round((stats.totalVideos / stats.totalFiles) * 100)}% del álbum`
          : 'Sin archivos aún',
      icon: Film,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="flex min-w-0 flex-col justify-between rounded-2xl border border-stone-200/80 bg-white p-3.5 text-ink shadow-sm sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium leading-tight text-ink-muted sm:text-xs">
                {card.label}
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-100 text-ink sm:h-8 sm:w-8">
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 sm:mt-3">
              <p className="truncate font-event-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl sm:font-medium">
                {card.value}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-subtle">{card.sublabel}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

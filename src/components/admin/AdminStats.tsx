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
      label: 'Almacenamiento usado',
      value: formatBytes(stats.totalSizeBytes),
      sublabel: 'Guardado en calidad original',
      icon: HardDrive,
    },
    {
      label: 'Invitados únicos',
      value: String(stats.uniqueGuests),
      sublabel: stats.uniqueGuests === 1 ? 'Con nombre registrado' : 'Con nombre registrado',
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
            className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm sm:p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">{card.label}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100 text-ink">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </div>
            <p className="mt-3 font-serif text-3xl font-medium tracking-tight text-ink">
              {card.value}
            </p>
            <p className="mt-1 text-[11px] text-ink-subtle">{card.sublabel}</p>
          </div>
        );
      })}
    </div>
  );
}

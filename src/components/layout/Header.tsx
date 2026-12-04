import { useState } from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../../config/env';
import type { EventConfig } from '../../types/eventConfig';
import { getInitials } from '../../utils/format';

interface HeaderProps {
  eventConfig: EventConfig;
  totalItems: number;
  isPublicGalleryEnabled: boolean;
  onOpenUpload: () => void;
  onNavigateAdmin: () => void;
  isAdminView: boolean;
  onNavigateHome: () => void;
}

export function Header({
  eventConfig,
  totalItems,
  isPublicGalleryEnabled,
  onOpenUpload,
  onNavigateAdmin,
  isAdminView,
  onNavigateHome,
}: HeaderProps) {
  const [logoError, setLogoError] = useState(false);

  const showLogoImage = Boolean(eventConfig.logoUrl) && !logoError;
  const initials = getInitials(eventConfig.clubName || eventConfig.eventTitle || 'EV');

  return (
    <header
      className="sticky top-0 z-30 border-b border-event backdrop-blur-md"
      style={{ backgroundColor: 'color-mix(in srgb, var(--color-bg) 88%, transparent)' }}
    >
      {APP_CONFIG.isDemoMode && (
        <div className="border-b border-amber-200/80 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900">
          Modo demostración local activo — configura{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
            VITE_APPS_SCRIPT_URL
          </code>{' '}
          para conectar tu Google Drive personal.
        </div>
      )}

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <button
          type="button"
          onClick={onNavigateHome}
          className="group flex min-w-0 items-center gap-3 text-left focus:outline-none"
        >
          {showLogoImage ? (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-event bg-white p-0.5 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <img
                src={eventConfig.logoUrl}
                alt={eventConfig.clubName || eventConfig.eventTitle}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-full w-full object-contain"
              />
            </span>
          ) : (
            <span className="btn-event-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-event-display text-base font-semibold tracking-tight shadow-sm transition-transform duration-200 group-hover:scale-105">
              {initials}
            </span>
          )}

          <div className="min-w-0">
            {eventConfig.clubName && (
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-event-accent">
                {eventConfig.clubName}
              </p>
            )}
            <div className="flex items-center gap-2">
              <span className="truncate font-event-display text-xl font-medium tracking-tight text-event-main sm:text-2xl">
                {eventConfig.eventTitle}
              </span>
              {eventConfig.eventDate && (
                <span className="hidden shrink-0 rounded-full border border-event bg-event-subtle px-2 py-0.5 text-[11px] font-medium text-event-muted sm:inline-block">
                  {eventConfig.eventDate}
                </span>
              )}
            </div>
            {!isAdminView && isPublicGalleryEnabled && totalItems > 0 && (
              <p className="text-[11px] text-event-muted">
                {totalItems} {totalItems === 1 ? 'recuerdo compartido' : 'recuerdos compartidos'}
              </p>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {isAdminView ? (
            <button
              type="button"
              onClick={onNavigateHome}
              className="rounded-full border border-event bg-event-surface px-4 py-2 text-xs font-medium text-event-main transition hover:opacity-85 sm:text-sm"
            >
              Volver a la galería
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenUpload}
                className="btn-event-primary inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium shadow-sm transition active:scale-[0.98] sm:px-5 sm:py-2.5 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">{eventConfig.uploadButtonText}</span>
                <span className="sm:hidden">Subir</span>
              </button>
              <button
                type="button"
                onClick={onNavigateAdmin}
                title="Panel de administración"
                aria-label="Panel de administración"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-event bg-event-surface text-event-muted transition hover:text-event-main"
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

import { Camera, Plus, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../../config/env';

interface HeaderProps {
  totalItems: number;
  isPublicGalleryEnabled: boolean;
  onOpenUpload: () => void;
  onNavigateAdmin: () => void;
  isAdminView: boolean;
  onNavigateHome: () => void;
}

export function Header({
  totalItems,
  isPublicGalleryEnabled,
  onOpenUpload,
  onNavigateAdmin,
  isAdminView,
  onNavigateHome,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-canvas/85 backdrop-blur-md">
      {APP_CONFIG.isDemoMode && (
        <div className="bg-amber-50 border-b border-amber-200/80 px-4 py-1.5 text-center text-xs text-amber-900">
          Modo demostración local activo — configura{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
            VITE_APPS_SCRIPT_URL
          </code>{' '}
          para conectar tu Google Drive personal.
        </div>
      )}

      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <button
          type="button"
          onClick={onNavigateHome}
          className="group flex items-center gap-3 text-left focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-canvas transition-transform duration-200 group-hover:scale-105">
            <Camera className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-serif text-xl font-medium tracking-tight text-ink sm:text-2xl">
                {APP_CONFIG.eventTitle}
              </span>
              {APP_CONFIG.eventDate && (
                <span className="hidden rounded-full bg-stone-200/70 px-2 py-0.5 text-[11px] font-medium text-ink-muted sm:inline-block">
                  {APP_CONFIG.eventDate}
                </span>
              )}
            </div>
            {!isAdminView && isPublicGalleryEnabled && totalItems > 0 && (
              <p className="text-[11px] text-ink-muted">
                {totalItems} {totalItems === 1 ? 'recuerdo compartido' : 'recuerdos compartidos'}
              </p>
            )}
          </div>
        </button>

        <div className="flex items-center gap-2 sm:gap-3">
          {isAdminView ? (
            <button
              type="button"
              onClick={onNavigateHome}
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:border-stone-400 hover:bg-stone-50 sm:text-sm"
            >
              Volver a la galería
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-sm transition hover:bg-stone-800 active:scale-[0.98] sm:px-5 sm:py-2.5 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>Subir recuerdos</span>
              </button>
              <button
                type="button"
                onClick={onNavigateAdmin}
                title="Panel de administración"
                aria-label="Panel de administración"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white text-ink-muted transition hover:border-stone-300 hover:text-ink"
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

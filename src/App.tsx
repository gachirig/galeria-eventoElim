import { useCallback, useEffect, useState } from 'react';
import { Camera, CloudUpload, Loader2, Lock, Sparkles } from 'lucide-react';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminPanel } from './components/admin/AdminPanel';
import { GalleryGrid } from './components/gallery/GalleryGrid';
import { Lightbox } from './components/gallery/Lightbox';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { UploadDrawer } from './components/upload/UploadDrawer';
import { useEventConfig } from './hooks/useEventConfig';
import { useGallery } from './hooks/useGallery';
import { useUploader } from './hooks/useUploader';
import type { MediaItem } from './types/media';

const ADMIN_SESSION_KEY = 'event_gallery_admin_code';

function isAdminRoute(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path === '/admin' || path.startsWith('/admin/') || hash === '#/admin';
}

export function App() {
  const [isAdminView, setIsAdminView] = useState<boolean>(() => isAdminRoute());
  const [adminCode, setAdminCode] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY);
    } catch {
      return null;
    }
  });

  const [uploadOpen, setUploadOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxItems, setLightboxItems] = useState<MediaItem[]>([]);

  // Carga configuración personalizada del evento (identidad, tema, textos, límites)
  const {
    config: eventConfig,
    limits,
    saving: savingConfig,
    updateEventConfig,
  } = useEventConfig();

  const gallery = useGallery(!isAdminView && eventConfig.publicGallery);

  // Estado de subida por archivo persistente en localStorage y vivo aunque se cierre el modal
  const handleFileUploaded = useCallback(
    (uploadedItem: MediaItem) => {
      gallery.prependUploadedItems([uploadedItem]);
    },
    [gallery]
  );

  const uploader = useUploader(limits, handleFileUploaded);

  const openUploadDrawer = useCallback(() => {
    setUploadOpen((alreadyOpen) => {
      if (!alreadyOpen && window.history.state?.galleryModal !== 'upload') {
        window.history.pushState(
          { galleryModal: 'upload' },
          '',
          window.location.pathname + window.location.search
        );
      }
      return true;
    });
  }, []);

  const closeUploadDrawer = useCallback(() => {
    setUploadOpen(false);
    if (window.history.state?.galleryModal === 'upload') {
      window.history.back();
    }
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null);
    if (window.history.state?.galleryModal === 'lightbox') {
      window.history.back();
    }
  }, []);

  // Sincronizar navegación del navegador (Atrás / Adelante en celular y PC)
  useEffect(() => {
    const handlePopState = () => {
      const modalState = window.history.state?.galleryModal;
      if (modalState !== 'lightbox') {
        setLightboxIndex(null);
      }
      if (modalState !== 'upload') {
        setUploadOpen(false);
      }
      setIsAdminView(isAdminRoute());
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  const navigateTo = useCallback((target: 'home' | 'admin') => {
    const nextPath = target === 'admin' ? '/admin' : '/';
    setLightboxIndex(null);
    setUploadOpen(false);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setIsAdminView(target === 'admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAdminAuthenticated = (code: string) => {
    setAdminCode(code);
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, code);
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  };

  const handleAdminLogout = () => {
    setAdminCode(null);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignorar
    }
  };

  const handleSelectMedia = (selected: MediaItem, visibleItems?: MediaItem[]) => {
    const sourceList = visibleItems && visibleItems.length > 0 ? visibleItems : gallery.items;
    const idx = sourceList.findIndex((i) => i.driveFileId === selected.driveFileId);
    if (idx >= 0) {
      if (window.history.state?.galleryModal !== 'lightbox') {
        window.history.pushState(
          { galleryModal: 'lightbox' },
          '',
          window.location.pathname + window.location.search
        );
      }
      setLightboxItems(sourceList);
      setLightboxIndex(idx);
    }
  };

  const hasUnfinishedUploads =
    uploader.summary.remainingCount > 0 || uploader.summary.failed > 0;

  return (
    <div className="flex min-h-screen flex-col bg-event-canvas font-event-body text-event-main">
      <Header
        eventConfig={eventConfig}
        totalItems={gallery.total}
        isPublicGalleryEnabled={eventConfig.publicGallery}
        onOpenUpload={openUploadDrawer}
        onNavigateAdmin={() => navigateTo('admin')}
        isAdminView={isAdminView}
        onNavigateHome={() => navigateTo('home')}
      />

      <main className="flex-1">
        {isAdminView ? (
          adminCode ? (
            <AdminPanel
              adminCode={adminCode}
              eventConfig={eventConfig}
              limits={limits}
              savingConfig={savingConfig}
              onSaveEventConfig={(payload) => updateEventConfig(adminCode, payload)}
              onLogout={handleAdminLogout}
              onMediaChanged={() => {
                void gallery.refresh();
              }}
            />
          ) : (
            <AdminLogin onAuthenticated={handleAdminAuthenticated} />
          )
        ) : (
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            {/* Barra discreta si el usuario cerró el modal pero quedan subidas activas o pausadas */}
            {hasUnfinishedUploads && !uploadOpen && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-event bg-event-surface px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2.5 text-xs">
                  {uploader.isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-event-accent" />
                  ) : (
                    <CloudUpload className="h-4 w-4 text-event-accent" />
                  )}
                  <span className="font-medium text-event-main">
                    {uploader.isUploading
                      ? `Subiendo archivos (${uploader.summary.overallProgress}%)`
                      : `${uploader.summary.remainingCount + uploader.summary.failed} ${
                          uploader.summary.remainingCount + uploader.summary.failed === 1
                            ? 'archivo pendiente'
                            : 'archivos pendientes'
                        } por reanudar`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openUploadDrawer}
                  className="btn-event-primary rounded-full px-3.5 py-1.5 text-xs font-medium transition"
                >
                  {uploader.isUploading ? 'Ver progreso' : 'Reanudar subida'}
                </button>
              </div>
            )}

            {/* Hero editorial minimalista dinámico */}
            <section className="mx-auto max-w-2xl py-12 text-center sm:py-16">
              {(eventConfig.clubName || eventConfig.eventDate) && (
                <p className="inline-flex items-center gap-1.5 rounded-full border border-event bg-event-surface px-3.5 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-event-accent">
                  <Sparkles className="h-3 w-3" />
                  {[eventConfig.clubName, eventConfig.eventDate].filter(Boolean).join(' • ')}
                </p>
              )}

              <h1 className="mt-4 font-event-display text-4xl font-medium tracking-tight text-event-main sm:text-6xl">
                {eventConfig.eventTitle}
              </h1>

              <p className="mx-auto mt-3.5 max-w-lg text-sm leading-relaxed text-event-muted sm:text-base">
                {eventConfig.eventSubtitle}
              </p>

              {eventConfig.welcomeText && (
                <p className="mx-auto mt-2.5 max-w-lg text-xs leading-relaxed text-event-subtle sm:text-sm">
                  {eventConfig.welcomeText}
                </p>
              )}

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={openUploadDrawer}
                  className="btn-event-primary inline-flex w-full items-center justify-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-medium shadow-md transition active:scale-[0.98] sm:w-auto"
                >
                  <CloudUpload className="h-4 w-4" />
                  {eventConfig.uploadButtonText}
                </button>
              </div>

              <p className="mt-4 text-xs text-event-subtle">
                Sin crear cuenta ni descargar apps • Calidad 100% original
              </p>
            </section>

            {/* Muro público de fotos del evento */}
            {eventConfig.publicGallery ? (
              <GalleryGrid
                items={gallery.items}
                total={gallery.total}
                hasMore={gallery.hasMore}
                loading={gallery.loading}
                loadingMore={gallery.loadingMore}
                error={gallery.error}
                eventTitle={eventConfig.eventTitle}
                uploadButtonText={eventConfig.uploadButtonText}
                onRefresh={() => void gallery.refresh()}
                onLoadMore={() => void gallery.loadMore()}
                onSelectMedia={handleSelectMedia}
                onOpenUpload={openUploadDrawer}
              />
            ) : (
              <section className="mx-auto max-w-md rounded-3xl border border-event bg-event-surface p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-event-subtle text-event-main">
                  <Lock className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="mt-4 font-event-display text-2xl font-medium text-event-main">
                  Álbum privado de recepción
                </h2>
                <p className="mt-2 text-sm text-event-muted">
                  El organizador ha configurado este enlace solo para recibir fotos y videos. Tus
                  archivos llegan directamente a su álbum privado.
                </p>
              </section>
            )}
          </div>
        )}
      </main>

      <Footer isAdminView={isAdminView} onNavigateAdmin={() => navigateTo('admin')} />

      {/* Botón flotante cómodo en móvil cuando el invitado recorre la galería */}
      {!isAdminView && !uploadOpen && lightboxIndex === null && (
        <button
          type="button"
          onClick={openUploadDrawer}
          aria-label={eventConfig.uploadButtonText}
          className="btn-event-primary fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-medium shadow-xl transition active:scale-95 sm:hidden"
        >
          <Camera className="h-4 w-4" />
          {uploader.isUploading ? `${uploader.summary.overallProgress}%` : 'Subir'}
        </button>
      )}

      {/* Modal de subida colaborativa */}
      <UploadDrawer
        open={uploadOpen}
        onClose={closeUploadDrawer}
        uploader={uploader}
        eventConfig={eventConfig}
        limits={limits}
      />

      {/* Lightbox profesional */}
      {lightboxIndex !== null && (
        <Lightbox
          items={lightboxItems.length > 0 ? lightboxItems : gallery.items}
          currentIndex={lightboxIndex}
          onClose={closeLightbox}
          onChangeIndex={setLightboxIndex}
        />
      )}
    </div>
  );
}

export default App;

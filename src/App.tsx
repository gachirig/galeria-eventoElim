import { useCallback, useEffect, useState } from 'react';
import { Camera, CloudUpload, Lock, Sparkles } from 'lucide-react';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminPanel } from './components/admin/AdminPanel';
import { GalleryGrid } from './components/gallery/GalleryGrid';
import { Lightbox } from './components/gallery/Lightbox';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { UploadDrawer } from './components/upload/UploadDrawer';
import { APP_CONFIG } from './config/env';
import { useGallery } from './hooks/useGallery';
import { fetchHealth } from './services/api';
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

  // Configuración sincronizada dinámicamente con el backend (con fallback al .env)
  const [publicGalleryEnabled, setPublicGalleryEnabled] = useState<boolean>(
    APP_CONFIG.enablePublicGallery
  );
  const [requireEventCode, setRequireEventCode] = useState<boolean>(
    APP_CONFIG.requireEventCode
  );
  const [limits, setLimits] = useState({
    maxImageMb: APP_CONFIG.maxImageMb,
    maxVideoMb: APP_CONFIG.maxVideoMb,
  });

  const gallery = useGallery(!isAdminView && publicGalleryEnabled);

  useEffect(() => {
    document.title = APP_CONFIG.eventTitle;
  }, []);

  // Consultar estado y límites del backend al iniciar
  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((health) => {
        if (!active) return;
        setPublicGalleryEnabled(APP_CONFIG.enablePublicGallery && health.publicGallery);
        setRequireEventCode(health.requireEventCode || APP_CONFIG.requireEventCode);
        if (health.limits) {
          setLimits({
            maxImageMb: health.limits.maxImageMb || APP_CONFIG.maxImageMb,
            maxVideoMb: health.limits.maxVideoMb || APP_CONFIG.maxVideoMb,
          });
        }
      })
      .catch(() => {
        // Si falla el health check, se mantienen los valores locales y la galería mostrará el aviso
      });

    return () => {
      active = false;
    };
  }, []);

  // Sincronizar navegación del navegador (Atrás / Adelante)
  useEffect(() => {
    const handlePopState = () => {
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

  const handleSelectMedia = (selected: MediaItem) => {
    const idx = gallery.items.findIndex((i) => i.driveFileId === selected.driveFileId);
    if (idx >= 0) {
      setLightboxIndex(idx);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <Header
        totalItems={gallery.total}
        isPublicGalleryEnabled={publicGalleryEnabled}
        onOpenUpload={() => setUploadOpen(true)}
        onNavigateAdmin={() => navigateTo('admin')}
        isAdminView={isAdminView}
        onNavigateHome={() => navigateTo('home')}
      />

      <main className="flex-1">
        {isAdminView ? (
          adminCode ? (
            <AdminPanel
              adminCode={adminCode}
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
            {/* Hero editorial minimalista */}
            <section className="mx-auto max-w-2xl py-12 text-center sm:py-16">
              {APP_CONFIG.eventDate && (
                <p className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
                  <Sparkles className="h-3 w-3" />
                  {APP_CONFIG.eventDate}
                </p>
              )}

              <h1 className="mt-4 font-serif text-4xl font-medium tracking-tight text-ink sm:text-6xl">
                {APP_CONFIG.eventTitle}
              </h1>

              <p className="mx-auto mt-3.5 max-w-lg text-sm leading-relaxed text-ink-muted sm:text-base">
                {APP_CONFIG.eventSubtitle}
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-canvas shadow-md shadow-stone-900/10 transition hover:bg-stone-800 active:scale-[0.98] sm:w-auto"
                >
                  <CloudUpload className="h-4 w-4" />
                  Subir fotos y videos
                </button>
              </div>

              <p className="mt-4 text-xs text-ink-subtle">
                Sin crear cuenta ni descargar apps • Calidad 100% original
              </p>
            </section>

            {/* Muro público de fotos del evento */}
            {publicGalleryEnabled ? (
              <GalleryGrid
                items={gallery.items}
                total={gallery.total}
                hasMore={gallery.hasMore}
                loading={gallery.loading}
                loadingMore={gallery.loadingMore}
                error={gallery.error}
                onRefresh={() => void gallery.refresh()}
                onLoadMore={() => void gallery.loadMore()}
                onSelectMedia={handleSelectMedia}
                onOpenUpload={() => setUploadOpen(true)}
              />
            ) : (
              <section className="mx-auto max-w-md rounded-3xl border border-stone-200/80 bg-white p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-ink">
                  <Lock className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="mt-4 font-serif text-2xl font-medium text-ink">
                  Álbum privado de recepción
                </h2>
                <p className="mt-2 text-sm text-ink-muted">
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
          onClick={() => setUploadOpen(true)}
          aria-label="Subir fotos y videos"
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3.5 text-sm font-medium text-canvas shadow-xl shadow-stone-900/20 transition hover:bg-stone-800 active:scale-95 sm:hidden"
        >
          <Camera className="h-4 w-4" />
          Subir
        </button>
      )}

      {/* Modal de subida colaborativa */}
      <UploadDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(newItems) => {
          gallery.prependUploadedItems(newItems);
        }}
        requireEventCode={requireEventCode}
        isPublicGalleryEnabled={publicGalleryEnabled}
        limits={limits}
      />

      {/* Lightbox profesional */}
      {lightboxIndex !== null && (
        <Lightbox
          items={gallery.items}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
        />
      )}
    </div>
  );
}

export default App;

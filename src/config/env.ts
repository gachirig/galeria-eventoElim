/**
 * Configuración tipada de la aplicación a partir de variables de entorno públicas (VITE_*).
 * Nunca incluye secretos ni credenciales del servidor.
 */

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true';
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const rawScriptUrl = (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();
const explicitDemoMode = parseBoolean(import.meta.env.VITE_DEMO_MODE, false);

export const APP_CONFIG = {
  appsScriptUrl: rawScriptUrl,
  /**
   * Si no hay VITE_APPS_SCRIPT_URL configurada o VITE_DEMO_MODE=true,
   * la app arranca en modo demostración local para pruebas inmediatas de interfaz.
   */
  isDemoMode: explicitDemoMode || rawScriptUrl.length === 0,
  eventTitle: (import.meta.env.VITE_EVENT_TITLE || 'Álbum del Evento').trim(),
  eventSubtitle: (
    import.meta.env.VITE_EVENT_SUBTITLE ||
    'Comparte tus fotos y videos en calidad original'
  ).trim(),
  eventDate: (import.meta.env.VITE_EVENT_DATE || '').trim(),
  enablePublicGallery: parseBoolean(import.meta.env.VITE_ENABLE_PUBLIC_GALLERY, true),
  requireEventCode: parseBoolean(import.meta.env.VITE_REQUIRE_EVENT_CODE, false),
  maxImageMb: parsePositiveInt(import.meta.env.VITE_MAX_IMAGE_MB, 30),
  maxVideoMb: parsePositiveInt(import.meta.env.VITE_MAX_VIDEO_MB, 300),
  maxFilesPerBatch: parsePositiveInt(import.meta.env.VITE_MAX_FILES_PER_BATCH, 25),
  galleryPageSize: 24,
  maxDirectFallbackBytes: 15 * 1024 * 1024, // 15 MB para respaldo base64
} as const;

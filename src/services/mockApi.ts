import {
  DEFAULT_EVENT_CONFIG,
  isSafeLogoUrl,
  mergeWithDefaults,
  type EventConfig,
  type EventConfigResponse,
  type SaveEventConfigPayload,
} from '../types/eventConfig';
import type {
  AdminDeleteResponse,
  AdminListResponse,
  AdminStats,
  AdminSyncResponse,
  GalleryListResponse,
  HealthResponse,
  MediaItem,
  MediaOrientation,
  UploadMetadata,
} from '../types/media';
import { resolveMimeType } from '../utils/validation';

/**
 * Servicio simulado exclusivamente para el modo demo local (cuando no hay
 * VITE_APPS_SCRIPT_URL configurado). Permite probar todo el flujo visualmente.
 * Código de administración en modo demo: "demo1234"
 */
export const DEMO_ADMIN_CODE = 'demo1234';
const DEMO_EVENT_CONFIG_KEY = 'event_gallery_demo_config_v1';

let demoStore: MediaItem[] = [
  {
    id: 'demo-1',
    driveFileId: 'demo-drive-1',
    fileName: 'IMG_2041_Ceremonia_Panoramica.jpg',
    mimeType: 'image/jpeg',
    mediaType: 'image',
    size: 4_250_000,
    uploadedAt: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
    guestName: 'Camila Mendoza',
    description: '¡Qué momento tan hermoso en la entrada!',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1800&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1800&q=90',
    webViewLink: '#',
    width: 1600,
    height: 1067,
    orientation: 'landscape',
  },
  {
    id: 'demo-2',
    driveFileId: 'demo-drive-2',
    fileName: 'IMG_2088_RetratoVertical.jpg',
    mimeType: 'image/jpeg',
    mediaType: 'image',
    size: 3_680_000,
    uploadedAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    guestName: 'Andrés Salgado',
    description: 'Los detalles florales quedaron increíbles.',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=800&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=1400&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=1400&q=90',
    webViewLink: '#',
    width: 900,
    height: 1350,
    orientation: 'portrait',
  },
  {
    id: 'demo-3',
    driveFileId: 'demo-drive-3',
    fileName: 'DSC04812_Brindis.jpg',
    mimeType: 'image/jpeg',
    mediaType: 'image',
    size: 5_120_000,
    uploadedAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
    guestName: 'Sofía Herrera',
    description: '¡Salud por muchos años de alegría!',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1800&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1800&q=90',
    webViewLink: '#',
    width: 1500,
    height: 1000,
    orientation: 'landscape',
  },
];

function computeDemoStats(items: MediaItem[]): AdminStats {
  const guests = new Map<string, string>();
  let totalPhotos = 0;
  let totalVideos = 0;
  let totalSizeBytes = 0;

  for (const item of items) {
    if (item.mediaType === 'video') totalVideos++;
    else totalPhotos++;
    totalSizeBytes += item.size;
    if (item.guestName.trim()) {
      guests.set(item.guestName.trim().toLowerCase(), item.guestName.trim());
    }
  }

  return {
    totalFiles: items.length,
    totalPhotos,
    totalVideos,
    totalSizeBytes,
    uniqueGuests: guests.size,
    guestNames: Array.from(guests.values()).sort((a, b) => a.localeCompare(b, 'es')),
  };
}

function detectOrientation(width?: number, height?: number): MediaOrientation | undefined {
  if (!width || !height) return undefined;
  const ratio = width / height;
  if (ratio > 1.15) return 'landscape';
  if (ratio < 0.88) return 'portrait';
  return 'square';
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readStoredDemoConfig(): EventConfig {
  try {
    const raw = localStorage.getItem(DEMO_EVENT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_EVENT_CONFIG };
    return mergeWithDefaults(JSON.parse(raw) as Partial<EventConfig>);
  } catch {
    return { ...DEFAULT_EVENT_CONFIG };
  }
}

export async function mockFetchHealth(): Promise<HealthResponse> {
  await wait(120);
  const cfg = readStoredDemoConfig();
  return {
    ok: true,
    status: 'demo',
    publicGallery: cfg.publicGallery,
    requireEventCode: cfg.requireEventCode,
    limits: { maxImageMb: 30, maxVideoMb: 300 },
  };
}

export async function mockFetchEventConfig(): Promise<EventConfigResponse> {
  await wait(120);
  return {
    ok: true,
    config: readStoredDemoConfig(),
    limits: { maxImageMb: 30, maxVideoMb: 300 },
  };
}

export async function mockSaveEventConfig(
  adminCode: string,
  payload: SaveEventConfigPayload
): Promise<EventConfigResponse> {
  await mockAdminAuth(adminCode);
  let logoUrl = payload.config.logoUrl;
  if (payload.logoUpload?.base64Data) {
    logoUrl = `data:${payload.logoUpload.mimeType};base64,${payload.logoUpload.base64Data}`;
  } else if (logoUrl && !isSafeLogoUrl(logoUrl) && !logoUrl.startsWith('data:image/')) {
    throw new Error('La URL del logo debe comenzar por https://');
  }

  const next: EventConfig = {
    ...payload.config,
    logoUrl,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(DEMO_EVENT_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Ignorar cuota de localStorage en modo demo
  }

  return {
    ok: true,
    config: next,
    limits: { maxImageMb: 30, maxVideoMb: 300 },
  };
}

export async function mockFetchGalleryPage(
  page: number,
  limit: number
): Promise<GalleryListResponse> {
  await wait(200);
  const start = (page - 1) * limit;
  const items = demoStore.slice(start, start + limit);
  return {
    ok: true,
    items,
    page,
    limit,
    total: demoStore.length,
    hasMore: start + items.length < demoStore.length,
  };
}

export async function mockUploadFile(
  file: File,
  metadata: UploadMetadata,
  onProgress: (percent: number, uploadedBytes?: number) => void,
  startProgress = 0,
  signal?: AbortSignal
): Promise<MediaItem> {
  const startPct = Math.max(5, Math.min(90, startProgress));
  for (let p = startPct; p <= 95; p += 15) {
    if (signal?.aborted) {
      throw new DOMException('Subida pausada por el usuario', 'AbortError');
    }
    onProgress(p, Math.round((file.size * p) / 100));
    await wait(140);
  }

  if (signal?.aborted) {
    throw new DOMException('Subida pausada por el usuario', 'AbortError');
  }

  const mimeType = resolveMimeType(file);
  const isVideo = mimeType.startsWith('video/');
  const objectUrl = URL.createObjectURL(file);
  const id = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const newItem: MediaItem = {
    id,
    driveFileId: `drive-${id}`,
    fileName: file.name,
    mimeType,
    mediaType: isVideo ? 'video' : 'image',
    size: file.size,
    uploadedAt: new Date().toISOString(),
    guestName: metadata.guestName.trim(),
    description: metadata.description.trim(),
    thumbnailUrl: objectUrl,
    fullImageUrl: objectUrl,
    previewUrl: objectUrl,
    downloadUrl: objectUrl,
    webViewLink: objectUrl,
    width: metadata.width,
    height: metadata.height,
    orientation: detectOrientation(metadata.width, metadata.height),
  };

  demoStore = [newItem, ...demoStore];
  onProgress(100, file.size);
  return newItem;
}

export async function mockAdminAuth(adminCode: string): Promise<void> {
  await wait(180);
  if (adminCode.trim() !== DEMO_ADMIN_CODE) {
    throw new Error(`Código incorrecto. En modo demo usa: ${DEMO_ADMIN_CODE}`);
  }
}

export async function mockAdminList(adminCode: string): Promise<AdminListResponse> {
  await mockAdminAuth(adminCode);
  return {
    ok: true,
    items: [...demoStore],
    stats: computeDemoStats(demoStore),
  };
}

export async function mockAdminDelete(
  adminCode: string,
  driveFileIds: string[]
): Promise<AdminDeleteResponse> {
  await mockAdminAuth(adminCode);
  const set = new Set(driveFileIds);
  demoStore = demoStore.filter((item) => !set.has(item.driveFileId));
  return {
    ok: true,
    deletedIds: driveFileIds,
    failedIds: [],
    stats: computeDemoStats(demoStore),
  };
}

export async function mockAdminSync(adminCode: string): Promise<AdminSyncResponse> {
  await mockAdminAuth(adminCode);
  return {
    ok: true,
    added: 0,
    removed: 0,
    items: [...demoStore],
    stats: computeDemoStats(demoStore),
  };
}

export async function mockAdminFetchThumbnails(
  adminCode: string,
  driveFileIds: string[]
): Promise<Record<string, string>> {
  await mockAdminAuth(adminCode);
  const map: Record<string, string> = {};
  const idSet = new Set(driveFileIds);
  for (const item of demoStore) {
    if (idSet.has(item.driveFileId) && item.thumbnailUrl) {
      map[item.driveFileId] = item.thumbnailUrl;
    }
  }
  return map;
}

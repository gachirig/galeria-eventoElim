import type {
  AdminDeleteResponse,
  AdminListResponse,
  AdminStats,
  AdminSyncResponse,
  GalleryListResponse,
  HealthResponse,
  MediaItem,
  UploadMetadata,
} from '../types/media';
import { resolveMimeType } from '../utils/validation';

/**
 * Servicio simulado exclusivamente para el modo demo local (cuando no hay
 * VITE_APPS_SCRIPT_URL configurado). Permite probar todo el flujo visualmente.
 * Código de administración en modo demo: "demo1234"
 */
export const DEMO_ADMIN_CODE = 'demo1234';

let demoStore: MediaItem[] = [
  {
    id: 'demo-1',
    driveFileId: 'demo-drive-1',
    fileName: 'IMG_2041_Ceremonia.jpg',
    mimeType: 'image/jpeg',
    mediaType: 'image',
    size: 4_250_000,
    uploadedAt: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
    guestName: 'Camila Mendoza',
    description: '¡Qué momento tan hermoso en la entrada!',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1800&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1800&q=90',
    webViewLink: '#',
  },
  {
    id: 'demo-2',
    driveFileId: 'demo-drive-2',
    fileName: 'IMG_2088_MesaPrincipal.jpg',
    mimeType: 'image/jpeg',
    mediaType: 'image',
    size: 3_680_000,
    uploadedAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    guestName: 'Andrés Salgado',
    description: 'Los detalles florales quedaron increíbles.',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=800&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=1800&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=1800&q=90',
    webViewLink: '#',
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
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=800&q=80',
    fullImageUrl:
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1800&q=90',
    previewUrl: '',
    downloadUrl:
      'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1800&q=90',
    webViewLink: '#',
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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mockFetchHealth(): Promise<HealthResponse> {
  await wait(150);
  return {
    ok: true,
    status: 'demo',
    publicGallery: true,
    requireEventCode: false,
    limits: { maxImageMb: 30, maxVideoMb: 300 },
  };
}

export async function mockFetchGalleryPage(
  page: number,
  limit: number
): Promise<GalleryListResponse> {
  await wait(250);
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
  onProgress: (percent: number) => void
): Promise<MediaItem> {
  for (let p = 10; p <= 95; p += 17) {
    onProgress(p);
    await wait(110);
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
  };

  demoStore = [newItem, ...demoStore];
  onProgress(100);
  return newItem;
}

export async function mockAdminAuth(adminCode: string): Promise<void> {
  await wait(200);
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

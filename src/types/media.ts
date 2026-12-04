export type MediaType = 'image' | 'video';
export type MediaOrientation = 'landscape' | 'portrait' | 'square';

export interface MediaItem {
  id: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  mediaType: MediaType;
  size: number;
  uploadedAt: string; // ISO 8601
  guestName: string;
  description: string;
  thumbnailUrl: string;
  fullImageUrl: string;
  previewUrl: string;
  downloadUrl: string;
  webViewLink: string;
  width?: number;
  height?: number;
  orientation?: MediaOrientation;
  md5Checksum?: string;
}

export interface GalleryListResponse {
  ok: true;
  items: MediaItem[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface AdminStats {
  totalFiles: number;
  totalPhotos: number;
  totalVideos: number;
  totalSizeBytes: number;
  uniqueGuests: number;
  guestNames: string[];
}

export interface AdminListResponse {
  ok: true;
  items: MediaItem[];
  stats: AdminStats;
}

export interface AdminDeleteResponse {
  ok: true;
  deletedIds: string[];
  failedIds: string[];
  stats: AdminStats;
}

export interface AdminSyncResponse {
  ok: true;
  added: number;
  removed: number;
  items: MediaItem[];
  stats: AdminStats;
}

export interface HealthResponse {
  ok: true;
  status: string;
  publicGallery: boolean;
  requireEventCode: boolean;
  limits: {
    maxImageMb: number;
    maxVideoMb: number;
  };
}

export type UploadItemStatus = 'pending' | 'uploading' | 'paused' | 'failed' | 'success';

export interface UploadTask {
  localId: string;
  /** Huella única (nombre + tamaño + lastModified) para reconectar archivos tras recargar */
  fingerprint: string;
  file: File | null;
  fileName: string;
  mimeType: string;
  mediaType: MediaType;
  size: number;
  lastModified: number;
  /** Session URI de Google Drive válida por 7 días para reanudación */
  sessionUri: string | null;
  status: UploadItemStatus;
  progress: number; // 0 a 100
  uploadedBytes: number;
  error?: string;
  /** Verdadero si el archivo falló validación permanente (tipo o tamaño excedido) */
  isValidationError?: boolean;
  /** Verdadero cuando se restauró desde localStorage tras recarga y requiere re-seleccionar el File */
  needsFileReattach?: boolean;
  uploadedItem?: MediaItem;
  updatedAt: number;
}

/** Compatibilidad de tipo con referencias anteriores */
export type UploadQueueItem = UploadTask;

export interface UploadMetadata {
  guestName: string;
  description: string;
  eventCode?: string;
  width?: number;
  height?: number;
}

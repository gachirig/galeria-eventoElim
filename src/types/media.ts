export type MediaType = 'image' | 'video';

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

export type UploadItemStatus = 'pending' | 'uploading' | 'processing' | 'done' | 'error';

export interface UploadQueueItem {
  localId: string;
  file: File;
  fileName: string;
  mimeType: string;
  mediaType: MediaType;
  size: number;
  previewUrl: string;
  status: UploadItemStatus;
  progress: number; // 0 a 100
  errorMessage?: string;
  uploadedItem?: MediaItem;
}

export interface UploadMetadata {
  guestName: string;
  description: string;
  eventCode?: string;
}

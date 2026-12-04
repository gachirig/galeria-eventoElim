import { APP_CONFIG } from '../config/env';
import type { MediaType } from '../types/media';
import { formatBytes } from './format';

const EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
};

export interface FileValidationResult {
  valid: boolean;
  mimeType: string;
  mediaType?: MediaType;
  error?: string;
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

export function resolveMimeType(file: File): string {
  const raw = (file.type || '').trim().toLowerCase();
  if (raw && (raw.startsWith('image/') || raw.startsWith('video/'))) {
    return raw;
  }
  const ext = getFileExtension(file.name);
  return EXTENSION_MIME_MAP[ext] || raw || 'application/octet-stream';
}

export function validateMediaFile(
  file: File,
  limits = { maxImageMb: APP_CONFIG.maxImageMb, maxVideoMb: APP_CONFIG.maxVideoMb }
): FileValidationResult {
  const ext = getFileExtension(file.name);
  const mimeType = resolveMimeType(file);
  const isImage = mimeType.startsWith('image/');
  const isVideo = mimeType.startsWith('video/');

  if ((!isImage && !isVideo) || (ext && !EXTENSION_MIME_MAP[ext])) {
    return {
      valid: false,
      mimeType,
      error: `Formato no compatible (${file.name}). Solo se permiten fotos y videos.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      mimeType,
      error: `El archivo "${file.name}" parece estar vacío o dañado.`,
    };
  }

  const mediaType: MediaType = isVideo ? 'video' : 'image';
  const maxMb = mediaType === 'video' ? limits.maxVideoMb : limits.maxImageMb;
  const maxBytes = maxMb * 1024 * 1024;

  if (file.size > maxBytes) {
    return {
      valid: false,
      mimeType,
      mediaType,
      error: `"${file.name}" pesa ${formatBytes(file.size)} y supera el máximo de ${maxMb} MB.`,
    };
  }

  return {
    valid: true,
    mimeType,
    mediaType,
  };
}

export const ACCEPTED_MEDIA_TYPES =
  'image/*,video/*,.heic,.heif,.mov,.mp4,.webm,.jpg,.jpeg,.png,.webp';

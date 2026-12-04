import { APP_CONFIG } from '../config/env';
import type {
  AdminDeleteResponse,
  AdminListResponse,
  AdminSyncResponse,
  GalleryListResponse,
  HealthResponse,
  MediaItem,
  UploadMetadata,
} from '../types/media';
import { resolveMimeType } from '../utils/validation';
import {
  mockAdminAuth,
  mockAdminDelete,
  mockAdminList,
  mockAdminSync,
  mockFetchGalleryPage,
  mockFetchHealth,
  mockUploadFile,
} from './mockApi';

export class ApiError extends Error {
  code: string;
  constructor(message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

interface RawApiResponse {
  ok: boolean;
  error?: string;
  code?: string;
}

/**
 * Envía peticiones POST a Google Apps Script utilizando `text/plain;charset=utf-8`
 * para evitar la petición preflight CORS `OPTIONS` que Apps Script no soporta.
 */
async function postToAppsScript<T extends RawApiResponse>(
  payload: Record<string, unknown>
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(APP_CONFIG.appsScriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
  } catch {
    throw new ApiError(
      'No se pudo conectar con el servidor. Verifica tu conexión a internet e inténtalo de nuevo.',
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw new ApiError(
      `El servidor devolvió un error inesperado (HTTP ${response.status}).`,
      'HTTP_ERROR'
    );
  }

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    throw new ApiError(
      'La respuesta del backend no es un JSON válido. Revisa que el Web App esté publicado para "Cualquier persona".',
      'INVALID_RESPONSE'
    );
  }

  if (!data.ok) {
    throw new ApiError(data.error || 'Error procesando la solicitud.', data.code || 'BACKEND_ERROR');
  }

  return data;
}

async function getFromAppsScript<T extends RawApiResponse>(
  params: Record<string, string | number>
): Promise<T> {
  const url = new URL(APP_CONFIG.appsScriptUrl);
  Object.entries(params).forEach(([key, val]) => {
    url.searchParams.set(key, String(val));
  });

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
  } catch {
    throw new ApiError(
      'No se pudo conectar con la galería. Revisa tu conexión a internet.',
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw new ApiError(`Error al consultar la galería (HTTP ${response.status}).`, 'HTTP_ERROR');
  }

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    throw new ApiError(
      'No se pudo leer la respuesta de Google Apps Script. Verifica los permisos de publicación del Web App.',
      'INVALID_RESPONSE'
    );
  }

  if (!data.ok) {
    throw new ApiError(data.error || 'Error obteniendo los datos.', data.code || 'BACKEND_ERROR');
  }

  return data;
}

/**
 * Sube el archivo binario directamente a la URL resumable de Google Drive
 * reportando el progreso real byte a byte.
 */
function putBinaryToDrive(
  uploadUrl: string,
  file: File,
  mimeType: string,
  onProgress: (percent: number) => void
): Promise<{ id: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        // Reservamos el último 5% para registrar los metadatos en Google Sheets
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id?: string };
          if (parsed.id) {
            resolve({ id: parsed.id });
            return;
          }
        } catch {
          // continúa al error de parseo
        }
        reject(new ApiError('Google Drive no devolvió el ID del archivo subido.', 'DRIVE_PARSE'));
      } else {
        reject(
          new ApiError(
            `Error al transferir el archivo a Google Drive (HTTP ${xhr.status}).`,
            'DRIVE_PUT_ERROR'
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('La conexión directa con Google Drive fue interrumpida.', 'DRIVE_PUT_NETWORK'));
    };

    xhr.ontimeout = () => {
      reject(new ApiError('Tiempo de espera agotado subiendo el archivo.', 'UPLOAD_TIMEOUT'));
    };

    xhr.send(file);
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new ApiError('No se pudo leer el archivo local.', 'FILE_READ_ERROR'));
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
 * API PÚBLICA EXPORTADA
 * ============================================================================ */

export async function fetchHealth(): Promise<HealthResponse> {
  if (APP_CONFIG.isDemoMode) return mockFetchHealth();
  return getFromAppsScript<HealthResponse>({ action: 'health' });
}

export async function fetchGalleryPage(
  page: number,
  limit = APP_CONFIG.galleryPageSize
): Promise<GalleryListResponse> {
  if (APP_CONFIG.isDemoMode) return mockFetchGalleryPage(page, limit);
  return getFromAppsScript<GalleryListResponse>({ action: 'list', page, limit });
}

interface InitUploadResponse extends RawApiResponse {
  ok: true;
  uploadUrl: string;
  sanitizedFileName: string;
  normalizedMimeType: string;
}

interface UploadCompleteResponse extends RawApiResponse {
  ok: true;
  item: MediaItem;
}

/**
 * Sube un archivo preservando nombre y calidad original:
 * 1. Intenta subida directa Resumable a Google Drive API v3 (ideal para fotos RAW/HEIC y videos HD/4K).
 * 2. Si el entorno de red bloquea el PUT directo y el archivo pesa <= 15 MB,
 *    usa automáticamente el modo de respaldo por Apps Script.
 */
export async function uploadMediaFile(
  file: File,
  metadata: UploadMetadata,
  onProgress: (percent: number) => void,
  onStageChange?: (stage: 'uploading' | 'processing') => void
): Promise<MediaItem> {
  if (APP_CONFIG.isDemoMode) {
    onStageChange?.('uploading');
    return mockUploadFile(file, metadata, onProgress);
  }

  const mimeType = resolveMimeType(file);
  onStageChange?.('uploading');
  onProgress(2);

  try {
    // Paso 1: Solicitar sesión resumable a Apps Script
    const session = await postToAppsScript<InitUploadResponse>({
      action: 'initUpload',
      fileName: file.name,
      mimeType,
      fileSize: file.size,
      guestName: metadata.guestName,
      description: metadata.description,
      eventCode: metadata.eventCode || '',
      origin: window.location.origin,
    });

    onProgress(5);

    // Paso 2: Subir binario directamente a Google Drive con progreso real
    const driveFile = await putBinaryToDrive(
      session.uploadUrl,
      file,
      session.normalizedMimeType || mimeType,
      onProgress
    );

    // Paso 3: Registrar metadatos en Google Sheets y habilitar miniatura pública
    onStageChange?.('processing');
    onProgress(97);

    const completed = await postToAppsScript<UploadCompleteResponse>({
      action: 'completeUpload',
      driveFileId: driveFile.id,
      guestName: metadata.guestName,
      description: metadata.description,
      eventCode: metadata.eventCode || '',
    });

    onProgress(100);
    return completed.item;
  } catch (err) {
    // Fallback automático si hubo bloqueo de red/CORS en el PUT directo y el archivo es <= 15 MB
    const isDirectPutNetworkError =
      err instanceof ApiError && err.code === 'DRIVE_PUT_NETWORK';

    if (isDirectPutNetworkError && file.size <= APP_CONFIG.maxDirectFallbackBytes) {
      onProgress(25);
      const base64Data = await fileToBase64(file);
      onProgress(55);
      onStageChange?.('processing');

      const fallbackRes = await postToAppsScript<UploadCompleteResponse>({
        action: 'uploadDirect',
        fileName: file.name,
        mimeType,
        fileSize: file.size,
        base64Data,
        guestName: metadata.guestName,
        description: metadata.description,
        eventCode: metadata.eventCode || '',
      });

      onProgress(100);
      return fallbackRes.item;
    }

    throw err;
  }
}

/* ============================================================================
 * API DEL PANEL DE ADMINISTRACIÓN
 * ============================================================================ */

export async function verifyAdminCode(adminCode: string): Promise<void> {
  if (APP_CONFIG.isDemoMode) return mockAdminAuth(adminCode);
  await postToAppsScript<RawApiResponse>({
    action: 'adminAuth',
    adminCode,
  });
}

export async function fetchAdminMedia(adminCode: string): Promise<AdminListResponse> {
  if (APP_CONFIG.isDemoMode) return mockAdminList(adminCode);
  return postToAppsScript<AdminListResponse>({
    action: 'adminList',
    adminCode,
  });
}

export async function deleteAdminMedia(
  adminCode: string,
  driveFileIds: string[]
): Promise<AdminDeleteResponse> {
  if (APP_CONFIG.isDemoMode) return mockAdminDelete(adminCode, driveFileIds);
  return postToAppsScript<AdminDeleteResponse>({
    action: 'adminDelete',
    adminCode,
    driveFileIds,
  });
}

export async function syncAdminDrive(adminCode: string): Promise<AdminSyncResponse> {
  if (APP_CONFIG.isDemoMode) return mockAdminSync(adminCode);
  return postToAppsScript<AdminSyncResponse>({
    action: 'adminSync',
    adminCode,
  });
}

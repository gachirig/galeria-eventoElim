import { APP_CONFIG } from '../config/env';
import type { EventConfigResponse, SaveEventConfigPayload } from '../types/eventConfig';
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
  mockAdminFetchThumbnails,
  mockAdminList,
  mockAdminSync,
  mockFetchEventConfig,
  mockFetchGalleryPage,
  mockFetchHealth,
  mockSaveEventConfig,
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
 * Sube el archivo binario (completo o reanudado desde startOffset con File.slice)
 * directamente a la URL resumable de Google Drive reportando el progreso real byte a byte.
 */
function putBinaryToDrive(
  uploadUrl: string,
  file: File,
  mimeType: string,
  onProgress: (percent: number, uploadedBytes: number) => void,
  startOffset = 0,
  onRegisterAbort?: (abortFn: () => void) => void
): Promise<{ id: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    const safeOffset = Math.max(0, Math.min(startOffset, file.size));
    const payload: Blob = safeOffset > 0 ? file.slice(safeOffset) : file;

    if (safeOffset > 0 && file.size > 0) {
      xhr.setRequestHeader('Content-Range', `bytes ${safeOffset}-${file.size - 1}/${file.size}`);
    }

    onRegisterAbort?.(() => {
      try {
        xhr.abort();
      } catch {
        // Ignorar si ya cerró
      }
    });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && file.size > 0) {
        const totalUploaded = Math.min(file.size, safeOffset + event.loaded);
        // Reservamos el último 5% para registrar los metadatos en Google Sheets
        const pct = Math.min(95, Math.round((totalUploaded / file.size) * 95));
        onProgress(pct, totalUploaded);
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
      } else if (xhr.status === 404 || xhr.status === 410) {
        reject(new ApiError('La sesión de subida expiró.', 'SESSION_EXPIRED'));
      } else {
        reject(
          new ApiError(
            `Error al transferir el archivo a Google Drive (HTTP ${xhr.status}).`,
            'DRIVE_PUT_ERROR'
          )
        );
      }
    };

    xhr.onabort = () => {
      reject(new ApiError('Subida pausada.', 'UPLOAD_PAUSED'));
    };

    xhr.onerror = () => {
      reject(
        new ApiError('La conexión directa con Google Drive fue interrumpida.', 'DRIVE_PUT_NETWORK')
      );
    };

    xhr.ontimeout = () => {
      reject(new ApiError('Tiempo de espera agotado subiendo el archivo.', 'UPLOAD_TIMEOUT'));
    };

    xhr.send(payload);
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () =>
      reject(new ApiError('No se pudo leer el archivo local.', 'FILE_READ_ERROR'));
    reader.readAsDataURL(file);
  });
}

/**
 * Lee las dimensiones naturales (width/height) de una imagen o video en el navegador
 * como respaldo para que la galería respete su orientación exacta desde el primer momento.
 */
export function readLocalMediaDimensions(
  file: File
): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const mime = resolveMimeType(file);
    const url = URL.createObjectURL(file);
    let settled = false;

    const finish = (dims: { width?: number; height?: number }) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(dims);
    };

    const timer = window.setTimeout(() => finish({}), 2500);

    if (mime.startsWith('image/')) {
      const img = new Image();
      img.onload = () => {
        window.clearTimeout(timer);
        finish({ width: img.naturalWidth || undefined, height: img.naturalHeight || undefined });
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish({});
      };
      img.src = url;
    } else if (mime.startsWith('video/')) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        finish({ width: video.videoWidth || undefined, height: video.videoHeight || undefined });
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        finish({});
      };
      video.src = url;
    } else {
      window.clearTimeout(timer);
      finish({});
    }
  });
}

/* ============================================================================
 * API PÚBLICA EXPORTADA
 * ============================================================================ */

export async function fetchHealth(): Promise<HealthResponse> {
  if (APP_CONFIG.isDemoMode) return mockFetchHealth();
  return getFromAppsScript<HealthResponse>({ action: 'health' });
}

export async function fetchEventConfig(): Promise<EventConfigResponse> {
  if (APP_CONFIG.isDemoMode) return mockFetchEventConfig();
  return getFromAppsScript<EventConfigResponse>({ action: 'getEventConfig' });
}

export async function saveEventConfig(
  adminCode: string,
  payload: SaveEventConfigPayload
): Promise<EventConfigResponse> {
  if (APP_CONFIG.isDemoMode) return mockSaveEventConfig(adminCode, payload);
  return postToAppsScript<EventConfigResponse & RawApiResponse>({
    action: 'saveEventConfig',
    adminCode,
    config: payload.config,
    uploadAccessCode: payload.uploadAccessCode || '',
    logoUpload: payload.logoUpload || null,
  });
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

export type ResumableStatusResult =
  | { state: 'complete'; driveFileId: string }
  | { state: 'incomplete'; startOffset: number }
  | { state: 'expired' };

/**
 * Consulta a Google Drive cuántos bytes se han recibido para un sessionUri dado
 * mediante un PUT vacío con `Content-Range: bytes *\/{fileSize}`.
 */
export function queryResumableUploadStatus(
  sessionUri: string,
  fileSize: number
): Promise<ResumableStatusResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', sessionUri, true);
    xhr.setRequestHeader('Content-Range', `bytes */${fileSize}`);

    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 201) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id?: string };
          if (parsed.id) {
            resolve({ state: 'complete', driveFileId: parsed.id });
            return;
          }
        } catch {
          // continúa
        }
        resolve({ state: 'expired' });
        return;
      }

      if (xhr.status === 308) {
        const rangeHeader = xhr.getResponseHeader('Range') || '';
        const match = rangeHeader.match(/bytes=0-(\d+)/i);
        const startOffset = match ? Math.min(fileSize, Number.parseInt(match[1], 10) + 1) : 0;
        resolve({ state: 'incomplete', startOffset });
        return;
      }

      if (xhr.status === 404 || xhr.status === 410) {
        resolve({ state: 'expired' });
        return;
      }

      reject(
        new ApiError(
          `No se pudo verificar el estado de la subida (HTTP ${xhr.status}).`,
          'RESUME_QUERY_ERROR'
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiError(
          'Sin conexión al consultar el progreso en Google Drive.',
          'DRIVE_PUT_NETWORK'
        )
      );
    };

    xhr.send();
  });
}

export async function initResumableUploadSession(
  file: File,
  metadata: UploadMetadata
): Promise<{ uploadUrl: string; normalizedMimeType: string }> {
  const mimeType = resolveMimeType(file);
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

  return {
    uploadUrl: session.uploadUrl,
    normalizedMimeType: session.normalizedMimeType || mimeType,
  };
}

export async function completeResumableUpload(
  driveFileId: string,
  metadata: UploadMetadata
): Promise<MediaItem> {
  const completed = await postToAppsScript<UploadCompleteResponse>({
    action: 'completeUpload',
    driveFileId,
    guestName: metadata.guestName,
    description: metadata.description,
    eventCode: metadata.eventCode || '',
    width: metadata.width || 0,
    height: metadata.height || 0,
  });
  return completed.item;
}

export interface ResumableUploadOptions {
  existingSessionUri?: string | null;
  onSessionUri?: (sessionUri: string) => void;
  onProgress: (percent: number, uploadedBytes: number) => void;
  onRegisterAbort?: (abortFn: () => void) => void;
  demoStartProgress?: number;
}

/**
 * Ejecuta o reanuda la subida de un único archivo preservando nombre y calidad original:
 * 1. Si ya existe un `existingSessionUri`, consulta con `PUT Content-Range: bytes *\/{size}`
 *    cuántos bytes se recibieron y continúa con `file.slice(startOffset)`.
 * 2. Si no existe sesión o expiró, solicita una nueva vía `initUpload` y la notifica para guardarla en localStorage.
 * 3. Si el PUT directo falla por red y el archivo pesa <= 15 MB, usa el respaldo existente `uploadDirect`.
 */
export async function uploadMediaFileResumable(
  file: File,
  metadata: UploadMetadata,
  options: ResumableUploadOptions
): Promise<MediaItem> {
  const dims =
    metadata.width && metadata.height
      ? { width: metadata.width, height: metadata.height }
      : await readLocalMediaDimensions(file);
  const enrichedMeta: UploadMetadata = { ...metadata, ...dims };

  if (APP_CONFIG.isDemoMode) {
    const controller = new AbortController();
    options.onRegisterAbort?.(() => controller.abort());
    const fakeSession =
      options.existingSessionUri || `demo://resumable/${Date.now()}-${Math.random().toString(36).slice(2)}`;
    options.onSessionUri?.(fakeSession);
    return mockUploadFile(
      file,
      enrichedMeta,
      (pct, bytes) => options.onProgress(pct, bytes ?? Math.round((file.size * pct) / 100)),
      options.demoStartProgress || 5,
      controller.signal
    );
  }

  const mimeType = resolveMimeType(file);
  let sessionUri = options.existingSessionUri || null;
  let normalizedMime = mimeType;
  let startOffset = 0;

  try {
    // 1. Si ya hay sessionUri guardado, consultar progreso real en Google Drive
    if (sessionUri) {
      const status = await queryResumableUploadStatus(sessionUri, file.size);
      if (status.state === 'complete') {
        options.onProgress(97, file.size);
        const item = await completeResumableUpload(status.driveFileId, enrichedMeta);
        options.onProgress(100, file.size);
        return item;
      }
      if (status.state === 'incomplete') {
        startOffset = status.startOffset;
        if (startOffset > 0 && file.size > 0) {
          options.onProgress(Math.min(95, Math.round((startOffset / file.size) * 95)), startOffset);
        }
      } else {
        // Sesión expirada -> crear una nueva
        sessionUri = null;
      }
    }

    // 2. Si no hay sesión activa, inicializar sesión resumable en Drive API v3
    if (!sessionUri) {
      const session = await initResumableUploadSession(file, enrichedMeta);
      sessionUri = session.uploadUrl;
      normalizedMime = session.normalizedMimeType;
      options.onSessionUri?.(sessionUri);
      options.onProgress(3, 0);
    }

    // 3. Transferir bytes (desde startOffset usando File.slice)
    let driveFile: { id: string };
    try {
      driveFile = await putBinaryToDrive(
        sessionUri,
        file,
        normalizedMime,
        options.onProgress,
        startOffset,
        options.onRegisterAbort
      );
    } catch (putErr) {
      // Si la sesión expiró justo antes del PUT, reintentar una vez con nueva sesión
      if (putErr instanceof ApiError && putErr.code === 'SESSION_EXPIRED') {
        const fresh = await initResumableUploadSession(file, enrichedMeta);
        sessionUri = fresh.uploadUrl;
        normalizedMime = fresh.normalizedMimeType;
        options.onSessionUri?.(sessionUri);
        driveFile = await putBinaryToDrive(
          sessionUri,
          file,
          normalizedMime,
          options.onProgress,
          0,
          options.onRegisterAbort
        );
      } else {
        throw putErr;
      }
    }

    // 4. Registrar metadatos en Google Sheets y habilitar miniatura
    options.onProgress(97, file.size);
    const completedItem = await completeResumableUpload(driveFile.id, enrichedMeta);
    options.onProgress(100, file.size);
    return completedItem;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'UPLOAD_PAUSED') {
      throw err;
    }

    // Respaldo automático existente para archivos <= 15 MB ante bloqueo de red/CORS en PUT directo
    const isDirectPutNetworkError =
      err instanceof ApiError && err.code === 'DRIVE_PUT_NETWORK' && startOffset === 0;

    if (isDirectPutNetworkError && file.size <= APP_CONFIG.maxDirectFallbackBytes) {
      options.onProgress(30, Math.round(file.size * 0.3));
      const base64Data = await fileToBase64(file);
      options.onProgress(65, Math.round(file.size * 0.65));

      const fallbackRes = await postToAppsScript<UploadCompleteResponse>({
        action: 'uploadDirect',
        fileName: file.name,
        mimeType,
        fileSize: file.size,
        base64Data,
        guestName: enrichedMeta.guestName,
        description: enrichedMeta.description,
        eventCode: enrichedMeta.eventCode || '',
        width: enrichedMeta.width || 0,
        height: enrichedMeta.height || 0,
      });

      options.onProgress(100, file.size);
      return fallbackRes.item;
    }

    throw err;
  }
}

/**
 * Wrapper de compatibilidad con la firma anterior de uploadMediaFile.
 */
export async function uploadMediaFile(
  file: File,
  metadata: UploadMetadata,
  onProgress: (percent: number) => void
): Promise<MediaItem> {
  return uploadMediaFileResumable(file, metadata, {
    onProgress: (percent) => onProgress(percent),
  });
}

/* ============================================================================
 * API DEL PANEL DE ADMINISTRACIÓN (sin cambios en autenticación existente)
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

interface AdminThumbnailsResponse extends RawApiResponse {
  ok: true;
  thumbnails: Record<string, string>;
}

export async function fetchAdminThumbnailsBatch(
  adminCode: string,
  driveFileIds: string[]
): Promise<Record<string, string>> {
  if (APP_CONFIG.isDemoMode) return mockAdminFetchThumbnails(adminCode, driveFileIds);
  const res = await postToAppsScript<AdminThumbnailsResponse>({
    action: 'adminFetchThumbnails',
    adminCode,
    driveFileIds,
  });
  return res.thumbnails || {};
}

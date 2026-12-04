/**
 * ============================================================================
 * BACKEND DE GALERÍA COLABORATIVA — GOOGLE APPS SCRIPT (Web App)
 * ============================================================================
 * Se ejecuta como el propietario ("Execute as: Me") y es accesible por
 * "Cualquier persona" ("Who has access: Anyone"), permitiendo que los
 * invitados suban fotos y videos en calidad original directamente a tu
 * Google Drive personal (Google One 5TB) sin iniciar sesión en Google.
 *
 * Arquitectura:
 * 1. Subida principal (Resumable Upload Drive API v3): Apps Script genera una
 *    URL de sesión efímera (válida 7 días) para un solo archivo. El navegador
 *    sube el binario directo a Google Drive con progreso real 0-100%, soporte
 *    de pausa/reanudación byte a byte (Content-Range + File.slice) y calidad
 *    100% original sin exponer tokens OAuth.
 * 2. Respaldo automático (Direct Base64 <= 15 MB): Si una red corporativa
 *    bloquea el PUT directo a Drive, Apps Script recibe el archivo y lo guarda.
 * 3. Almacenamiento de metadatos y configuración (Google Sheet privado en Drive):
 *    - Pestaña "MediaMetadata": metadatos de archivos, dimensiones y md5Checksum.
 *    - Pestaña "EventConfig": identidad, logo, tema, colores, tipografía y textos.
 * 4. Endpoints disponibles:
 *    - GET : health, list, getEventConfig
 *    - POST: initUpload, completeUpload, uploadDirect, getEventConfig,
 *            saveEventConfig, adminAuth, adminList, adminDelete, adminSync,
 *            adminFetchThumbnails
 *
 * CONFIGURACIÓN EN PROPIEDADES DEL SCRIPT (Configuración del proyecto -> Propiedades):
 * - DRIVE_FOLDER_ID       (OBLIGATORIO): ID de la carpeta en tu Google Drive.
 * - ADMIN_CODE            (OBLIGATORIO): Código secreto para el panel /admin.
 * - METADATA_SHEET_ID     (OPCIONAL): Se crea automáticamente si se omite.
 * - UPLOAD_ACCESS_CODE    (OPCIONAL): Código de evento para invitados (editable en /admin).
 * - PUBLIC_GALLERY        (OPCIONAL): "true" (defecto) o "false" (editable en /admin).
 * - MAKE_FILES_PUBLIC_VIEW(OPCIONAL): "true" (defecto) para mostrar en galería sin login.
 * - MAX_IMAGE_MB          (OPCIONAL): "30" por defecto.
 * - MAX_VIDEO_MB          (OPCIONAL): "300" por defecto.
 * - PERMANENT_DELETE      (OPCIONAL): "false" (envía a papelera) o "true" (borra permanente).
 * - ALLOWED_ORIGINS       (OPCIONAL): Orígenes permitidos separados por coma.
 * - RATE_LIMIT_PER_MINUTE (OPCIONAL): "30" peticiones de subida por minuto por defecto.
 * ============================================================================
 */

const SHEET_NAME = 'MediaMetadata';
const EVENT_CONFIG_SHEET_NAME = 'EventConfig';
const SHEET_HEADERS = [
  'id',
  'driveFileId',
  'fileName',
  'mimeType',
  'mediaType',
  'size',
  'uploadedAt',
  'guestName',
  'description',
  'webViewLink',
  'width',
  'height',
  'md5Checksum',
];

const ALLOWED_MIME_PREFIXES = ['image/', 'video/'];
const ALLOWED_EXTENSIONS = [
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff',
  'mp4', 'mov', 'm4v', 'webm', '3gp', '3g2', 'mkv', 'avi',
];

const MAX_DIRECT_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB máximo para ruta de respaldo base64
const MAX_GUEST_NAME_LEN = 80;
const MAX_DESCRIPTION_LEN = 400;

/**
 * Función de utilidad para probar tu configuración desde el editor de Apps Script.
 * Ejecútala una vez después de configurar DRIVE_FOLDER_ID y ADMIN_CODE en Propiedades del script.
 */
function verifySetup() {
  const cfg = getConfig_();
  const folderRes = driveApiRequest_(
    'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(cfg.folderId) + '?fields=id,name,mimeType',
    'get'
  );
  if (folderRes.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('El DRIVE_FOLDER_ID configurado no corresponde a una carpeta.');
  }
  const sheet = getOrCreateMetadataSheet_(cfg);
  Logger.log('Configuración verificada correctamente.');
  Logger.log('Carpeta de destino: ' + folderRes.name + ' (' + folderRes.id + ')');
  Logger.log('Hoja de metadatos privada: ' + sheet.getParent().getUrl());
}

/* ============================================================================
 * PUNTOS DE ENTRADA HTTP (doGet / doPost)
 * ============================================================================ */

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || 'health').trim();

    if (action === 'health') {
      const cfg = getConfig_();
      return jsonResponse_({
        ok: true,
        status: 'ready',
        publicGallery: cfg.publicGallery,
        requireEventCode: Boolean(cfg.uploadAccessCode),
        limits: {
          maxImageMb: cfg.maxImageMb,
          maxVideoMb: cfg.maxVideoMb,
        },
      });
    }

    if (action === 'getEventConfig') {
      return jsonResponse_(handleGetEventConfig_());
    }

    if (action === 'list') {
      const cfg = getConfig_();
      if (!cfg.publicGallery) {
        return jsonResponse_({
          ok: false,
          error: 'La galería pública está desactivada por el organizador.',
          code: 'GALLERY_DISABLED',
        });
      }
      const page = Math.max(1, parseInt(params.page || '1', 10) || 1);
      const limit = Math.min(60, Math.max(1, parseInt(params.limit || '24', 10) || 24));
      const allItems = readAllMediaItems_(cfg);
      const total = allItems.length;
      const start = (page - 1) * limit;
      const items = allItems.slice(start, start + limit);

      return jsonResponse_({
        ok: true,
        items: items,
        page: page,
        limit: limit,
        total: total,
        hasMore: start + items.length < total,
      });
    }

    return jsonResponse_({
      ok: false,
      error: 'Acción GET no soportada.',
      code: 'UNKNOWN_ACTION',
    });
  } catch (err) {
    return errorResponse_(err);
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({
        ok: false,
        error: 'Solicitud vacía o mal formada.',
        code: 'EMPTY_BODY',
      });
    }

    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return jsonResponse_({
        ok: false,
        error: 'El cuerpo JSON de la solicitud no es válido.',
        code: 'INVALID_JSON',
      });
    }

    const action = String(payload.action || '').trim();

    switch (action) {
      case 'initUpload':
        return jsonResponse_(handleInitUpload_(payload));
      case 'completeUpload':
        return jsonResponse_(handleCompleteUpload_(payload));
      case 'uploadDirect':
        return jsonResponse_(handleUploadDirect_(payload));
      case 'getEventConfig':
        return jsonResponse_(handleGetEventConfig_());
      case 'saveEventConfig':
        return jsonResponse_(handleSaveEventConfig_(payload));
      case 'adminAuth':
        return jsonResponse_(handleAdminAuth_(payload));
      case 'adminList':
        return jsonResponse_(handleAdminList_(payload));
      case 'adminDelete':
        return jsonResponse_(handleAdminDelete_(payload));
      case 'adminSync':
        return jsonResponse_(handleAdminSync_(payload));
      case 'adminFetchThumbnails':
        return jsonResponse_(handleAdminFetchThumbnails_(payload));
      default:
        return jsonResponse_({
          ok: false,
          error: 'Acción POST no soportada: ' + action,
          code: 'UNKNOWN_ACTION',
        });
    }
  } catch (err) {
    return errorResponse_(err);
  }
}

/* ============================================================================
 * MANEJADORES DE SUBIDA PARA INVITADOS
 * ============================================================================ */

/**
 * Paso 1 (Ruta principal): Valida archivo y crea una sesión de subida resumable
 * en Google Drive API v3 vinculada al Origin del cliente.
 */
function handleInitUpload_(payload) {
  const cfg = getConfig_();
  validateUploadAccessCode_(cfg, payload.eventCode);
  enforceRateLimit_(cfg);

  const validated = validateIncomingFileMeta_(cfg, {
    fileName: payload.fileName,
    mimeType: payload.mimeType,
    fileSize: payload.fileSize,
    guestName: payload.guestName,
    description: payload.description,
  });

  const origin = resolveAllowedOrigin_(cfg, payload.origin);

  const metadata = {
    name: validated.fileName,
    parents: [cfg.folderId],
    description: buildDriveDescription_(validated.guestName, validated.description),
  };

  const headers = {
    Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': validated.mimeType,
    'X-Upload-Content-Length': String(validated.fileSize),
  };

  if (origin) {
    headers.Origin = origin;
  }

  const response = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,createdTime,webViewLink',
    {
      method: 'post',
      headers: headers,
      payload: JSON.stringify(metadata),
      muteHttpExceptions: true,
    }
  );

  const statusCode = response.getResponseCode();
  if (statusCode < 200 || statusCode >= 300) {
    throw createAppError_(
      'No se pudo iniciar la subida en Google Drive (HTTP ' + statusCode + ').',
      'DRIVE_INIT_FAILED'
    );
  }

  const resHeaders = response.getAllHeaders();
  const uploadUrl = resHeaders.Location || resHeaders.location;
  if (!uploadUrl) {
    throw createAppError_(
      'Google Drive no devolvió una URL de subida válida.',
      'DRIVE_NO_LOCATION'
    );
  }

  return {
    ok: true,
    uploadUrl: uploadUrl,
    sanitizedFileName: validated.fileName,
    normalizedMimeType: validated.mimeType,
  };
}

/**
 * Paso 2 (Ruta principal): Verifica que el archivo exista realmente dentro de
 * nuestra carpeta de Drive, configura permisos de lectura si aplica y guarda
 * los metadatos en Google Sheets.
 */
function handleCompleteUpload_(payload) {
  const cfg = getConfig_();
  validateUploadAccessCode_(cfg, payload.eventCode);

  const driveFileId = String(payload.driveFileId || '').trim();
  if (!driveFileId || !/^[a-zA-Z0-9_-]{10,120}$/.test(driveFileId)) {
    throw createAppError_('Identificador de archivo inválido.', 'INVALID_FILE_ID');
  }

  const driveFile = driveApiRequest_(
    'https://www.googleapis.com/drive/v3/files/' +
      encodeURIComponent(driveFileId) +
      '?fields=id,name,mimeType,size,parents,createdTime,webViewLink,trashed,md5Checksum,imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height)',
    'get'
  );

  if (driveFile.trashed) {
    throw createAppError_('El archivo fue eliminado.', 'FILE_TRASHED');
  }

  const parents = Array.isArray(driveFile.parents) ? driveFile.parents : [];
  if (parents.indexOf(cfg.folderId) === -1) {
    throw createAppError_(
      'El archivo no pertenece a la carpeta del evento.',
      'INVALID_FOLDER_PARENT'
    );
  }

  const mimeType = normalizeMimeType_(driveFile.mimeType, driveFile.name);
  const fileSize = Number(driveFile.size || 0);
  const mediaType = getMediaType_(mimeType);

  if (!mediaType) {
    // Limpieza defensiva si alguien subió un tipo no permitido
    safeDeleteDriveFile_(driveFileId, true);
    throw createAppError_('Tipo de archivo no permitido.', 'INVALID_FILE_TYPE');
  }

  const maxBytes = (mediaType === 'video' ? cfg.maxVideoMb : cfg.maxImageMb) * 1024 * 1024;
  if (fileSize > maxBytes) {
    safeDeleteDriveFile_(driveFileId, true);
    throw createAppError_(
      'El archivo excede el tamaño máximo permitido.',
      'FILE_TOO_LARGE'
    );
  }

  if (cfg.makeFilesPublicView) {
    grantPublicReadPermission_(driveFileId);
  }

  const guestName = sanitizeText_(payload.guestName, MAX_GUEST_NAME_LEN);
  const description = sanitizeText_(payload.description, MAX_DESCRIPTION_LEN);
  const dims = extractMediaDimensions_(driveFile, payload.width, payload.height);

  const item = buildMediaItem_({
    id: Utilities.getUuid(),
    driveFileId: driveFile.id,
    fileName: driveFile.name,
    mimeType: mimeType,
    mediaType: mediaType,
    size: fileSize,
    uploadedAt: driveFile.createdTime || new Date().toISOString(),
    guestName: guestName,
    description: description,
    webViewLink: driveFile.webViewLink || 'https://drive.google.com/file/d/' + driveFile.id + '/view',
    width: dims.width,
    height: dims.height,
    md5Checksum: String(driveFile.md5Checksum || ''),
  });

  appendMetadataRow_(cfg, item);

  return {
    ok: true,
    item: item,
  };
}

/**
 * Ruta de respaldo (<= 15 MB): Sube el archivo codificado en base64 a través de
 * Apps Script si el navegador o red del invitado bloquea el PUT directo a Drive.
 */
function handleUploadDirect_(payload) {
  const cfg = getConfig_();
  validateUploadAccessCode_(cfg, payload.eventCode);
  enforceRateLimit_(cfg);

  const base64Data = String(payload.base64Data || '').trim();
  if (!base64Data) {
    throw createAppError_('No se recibieron los datos del archivo.', 'EMPTY_FILE_DATA');
  }

  const validated = validateIncomingFileMeta_(cfg, {
    fileName: payload.fileName,
    mimeType: payload.mimeType,
    fileSize: payload.fileSize,
    guestName: payload.guestName,
    description: payload.description,
  });

  if (validated.fileSize > MAX_DIRECT_UPLOAD_BYTES) {
    throw createAppError_(
      'El archivo supera el límite de 15 MB para el modo de subida alternativo.',
      'DIRECT_UPLOAD_TOO_LARGE'
    );
  }

  const decodedBytes = Utilities.base64Decode(base64Data);
  const actualSize = decodedBytes.length;

  const maxBytes =
    (validated.mediaType === 'video' ? cfg.maxVideoMb : cfg.maxImageMb) * 1024 * 1024;
  if (actualSize > maxBytes || actualSize > MAX_DIRECT_UPLOAD_BYTES) {
    throw createAppError_('El archivo excede el tamaño máximo permitido.', 'FILE_TOO_LARGE');
  }

  const blob = Utilities.newBlob(decodedBytes, validated.mimeType, validated.fileName);
  const folder = DriveApp.getFolderById(cfg.folderId);
  const createdFile = folder.createFile(blob);
  createdFile.setDescription(buildDriveDescription_(validated.guestName, validated.description));

  const driveFileId = createdFile.getId();
  if (cfg.makeFilesPublicView) {
    grantPublicReadPermission_(driveFileId);
  }

  const dims = extractMediaDimensions_(null, payload.width, payload.height);

  const item = buildMediaItem_({
    id: Utilities.getUuid(),
    driveFileId: driveFileId,
    fileName: createdFile.getName(),
    mimeType: validated.mimeType,
    mediaType: validated.mediaType,
    size: actualSize,
    uploadedAt: new Date().toISOString(),
    guestName: validated.guestName,
    description: validated.description,
    webViewLink: createdFile.getUrl(),
    width: dims.width,
    height: dims.height,
  });

  appendMetadataRow_(cfg, item);

  return {
    ok: true,
    item: item,
  };
}

/* ============================================================================
 * MANEJADORES DEL PANEL DE ADMINISTRACIÓN
 * ============================================================================ */

function handleAdminAuth_(payload) {
  const cfg = getConfig_();
  assertAdminCode_(cfg, payload.adminCode);
  return { ok: true };
}

function handleAdminList_(payload) {
  const cfg = getConfig_();
  assertAdminCode_(cfg, payload.adminCode);

  const items = readAllMediaItems_(cfg);
  const stats = computeStats_(items);

  return {
    ok: true,
    items: items,
    stats: stats,
  };
}

function handleAdminDelete_(payload) {
  const cfg = getConfig_();
  assertAdminCode_(cfg, payload.adminCode);

  const rawIds = Array.isArray(payload.driveFileIds)
    ? payload.driveFileIds
    : payload.driveFileId
    ? [payload.driveFileId]
    : [];

  const driveFileIds = rawIds
    .map(function (id) {
      return String(id || '').trim();
    })
    .filter(function (id) {
      return /^[a-zA-Z0-9_-]{10,120}$/.test(id);
    });

  if (driveFileIds.length === 0) {
    throw createAppError_('No se especificaron archivos válidos para eliminar.', 'NO_FILES_SELECTED');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = getOrCreateMetadataSheet_(cfg);
    const values = sheet.getDataRange().getValues();
    const existingSet = {};

    for (let i = 1; i < values.length; i++) {
      const idInSheet = String(values[i][1] || '').trim();
      if (idInSheet) existingSet[idInSheet] = true;
    }

    const deletedIds = [];
    const failedIds = [];

    for (let j = 0; j < driveFileIds.length; j++) {
      const targetId = driveFileIds[j];
      if (!existingSet[targetId]) {
        failedIds.push(targetId);
        continue;
      }

      try {
        safeDeleteDriveFile_(targetId, cfg.permanentDelete);
        deletedIds.push(targetId);
      } catch (deleteErr) {
        failedIds.push(targetId);
      }
    }

    if (deletedIds.length > 0) {
      const deletedLookup = {};
      deletedIds.forEach(function (id) {
        deletedLookup[id] = true;
      });

      // Borrar de abajo hacia arriba para no desplazar los índices
      for (let row = values.length - 1; row >= 1; row--) {
        const rowFileId = String(values[row][1] || '').trim();
        if (deletedLookup[rowFileId]) {
          sheet.deleteRow(row + 1);
        }
      }
    }

    const remainingItems = readAllMediaItems_(cfg);
    return {
      ok: true,
      deletedIds: deletedIds,
      failedIds: failedIds,
      stats: computeStats_(remainingItems),
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Sincroniza la carpeta de Google Drive con la hoja de metadatos:
 * - Incorpora archivos subidos manualmente a Drive.
 * - Elimina registros cuyos archivos ya fueron borrados manualmente en Drive.
 */
function handleAdminSync_(payload) {
  const cfg = getConfig_();
  assertAdminCode_(cfg, payload.adminCode);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const driveFiles = listAllDriveFolderFiles_(cfg.folderId);
    const driveMap = {};
    driveFiles.forEach(function (file) {
      driveMap[file.id] = file;
    });

    const sheet = getOrCreateMetadataSheet_(cfg);
    const values = sheet.getDataRange().getValues();
    const existingMap = {};
    let removed = 0;

    // 1. Quitar filas que ya no existen en la carpeta de Drive
    for (let r = values.length - 1; r >= 1; r--) {
      const driveId = String(values[r][1] || '').trim();
      if (!driveId || !driveMap[driveId]) {
        sheet.deleteRow(r + 1);
        removed++;
      } else {
        existingMap[driveId] = true;
      }
    }

    // 2. Agregar archivos nuevos encontrados en Drive
    const rowsToAdd = [];
    driveFiles.forEach(function (file) {
      if (existingMap[file.id]) return;
      const mimeType = normalizeMimeType_(file.mimeType, file.name);
      const mediaType = getMediaType_(mimeType);
      if (!mediaType) return;

      if (cfg.makeFilesPublicView) {
        try {
          grantPublicReadPermission_(file.id);
        } catch (permErr) {
          // Continuar si el permiso ya existe o no se puede modificar
        }
      }

      const dims = extractMediaDimensions_(file, 0, 0);
      rowsToAdd.push([
        Utilities.getUuid(),
        file.id,
        escapeSheetFormula_(file.name),
        mimeType,
        mediaType,
        Number(file.size || 0),
        file.createdTime || new Date().toISOString(),
        '',
        '',
        file.webViewLink || 'https://drive.google.com/file/d/' + file.id + '/view',
        dims.width || '',
        dims.height || '',
        String(file.md5Checksum || ''),
      ]);
    });

    if (rowsToAdd.length > 0) {
      const startRow = sheet.getLastRow() + 1;
      const range = sheet.getRange(startRow, 1, rowsToAdd.length, SHEET_HEADERS.length);
      range.setValues(rowsToAdd);
    }

    // 3. Rellenar width/height/md5Checksum faltantes en filas existentes para detección exacta
    const currentLastRow = sheet.getLastRow();
    if (currentLastRow > 1) {
      const existingRows = sheet
        .getRange(2, 1, currentLastRow - 1, SHEET_HEADERS.length)
        .getValues();
      let dirty = false;
      for (let idx = 0; idx < existingRows.length; idx++) {
        const dId = String(existingRows[idx][1] || '').trim();
        const driveInfo = driveMap[dId];
        if (!driveInfo) continue;

        const hasDims = Number(existingRows[idx][10] || 0) > 0 && Number(existingRows[idx][11] || 0) > 0;
        if (!hasDims) {
          const d = extractMediaDimensions_(driveInfo, 0, 0);
          if (d.width && d.height) {
            existingRows[idx][10] = d.width;
            existingRows[idx][11] = d.height;
            dirty = true;
          }
        }
        if (!existingRows[idx][12] && driveInfo.md5Checksum) {
          existingRows[idx][12] = String(driveInfo.md5Checksum);
          dirty = true;
        }
      }
      if (dirty) {
        sheet.getRange(2, 1, existingRows.length, SHEET_HEADERS.length).setValues(existingRows);
      }
    }

    const allItems = readAllMediaItems_(cfg);
    return {
      ok: true,
      added: rowsToAdd.length,
      removed: removed,
      items: allItems,
      stats: computeStats_(allItems),
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Descarga miniaturas ultra-ligeras (64px, ~1.5 KB) en lote desde Drive para
 * que el panel de administración calcule huellas visuales (dHash) sin errores CORS.
 */
function handleAdminFetchThumbnails_(payload) {
  const cfg = getConfig_();
  assertAdminCode_(cfg, payload.adminCode);

  const rawIds = Array.isArray(payload.driveFileIds) ? payload.driveFileIds : [];
  const ids = rawIds
    .map(function (id) {
      return String(id || '').trim();
    })
    .filter(function (id) {
      return /^[a-zA-Z0-9_-]{10,120}$/.test(id);
    })
    .slice(0, 15);

  if (ids.length === 0) {
    return { ok: true, thumbnails: {} };
  }

  const token = ScriptApp.getOAuthToken();
  const requests = ids.map(function (id) {
    return {
      url: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w64',
      method: 'get',
      headers: {
        Authorization: 'Bearer ' + token,
      },
      muteHttpExceptions: true,
    };
  });

  const responses = UrlFetchApp.fetchAll(requests);
  const thumbnails = {};

  for (let i = 0; i < responses.length; i++) {
    try {
      const res = responses[i];
      if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
        const blob = res.getBlob();
        const contentType = String(blob.getContentType() || 'image/jpeg');
        if (contentType.indexOf('image/') === 0) {
          const b64 = Utilities.base64Encode(blob.getBytes());
          thumbnails[ids[i]] = 'data:' + contentType + ';base64,' + b64;
        }
      }
    } catch (thumbErr) {
      // Omitir archivos cuya miniatura no esté disponible todavía
    }
  }

  return {
    ok: true,
    thumbnails: thumbnails,
  };
}

/* ============================================================================
 * CAPA DE METADATOS (GOOGLE SHEETS PRIVADO EN TU DRIVE)
 * ============================================================================ */

function getOrCreateSpreadsheet_(cfg) {
  const props = PropertiesService.getScriptProperties();
  let spreadsheet = null;

  if (cfg.metadataSheetId) {
    try {
      spreadsheet = SpreadsheetApp.openById(cfg.metadataSheetId);
    } catch (e) {
      spreadsheet = null;
    }
  }

  if (!spreadsheet) {
    spreadsheet = SpreadsheetApp.create('EventGallery_Metadata_' + cfg.folderId.slice(0, 8));
    props.setProperty('METADATA_SHEET_ID', spreadsheet.getId());
  }

  return spreadsheet;
}

function getOrCreateMetadataSheet_(cfg) {
  const spreadsheet = getOrCreateSpreadsheet_(cfg);

  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.getSheets()[0];
    sheet.setName(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < SHEET_HEADERS.length) {
    // Migración no destructiva: añade columnas width/height/md5Checksum a hojas existentes
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
  }

  return sheet;
}

function appendMetadataRow_(cfg, item) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getOrCreateMetadataSheet_(cfg);
    const nextRow = sheet.getLastRow() + 1;
    const rowValues = [
      item.id,
      item.driveFileId,
      escapeSheetFormula_(item.fileName),
      item.mimeType,
      item.mediaType,
      item.size,
      item.uploadedAt,
      escapeSheetFormula_(item.guestName),
      escapeSheetFormula_(item.description),
      item.webViewLink,
      item.width || '',
      item.height || '',
      item.md5Checksum || '',
    ];
    const range = sheet.getRange(nextRow, 1, 1, SHEET_HEADERS.length);
    range.setValues([rowValues]);
  } finally {
    lock.releaseLock();
  }
}

function readAllMediaItems_(cfg) {
  const sheet = getOrCreateMetadataSheet_(cfg);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const colsToRead = Math.max(10, Math.min(sheet.getLastColumn(), SHEET_HEADERS.length));
  const values = sheet.getRange(2, 1, lastRow - 1, colsToRead).getValues();
  const items = [];

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const driveFileId = String(row[1] || '').trim();
    if (!driveFileId) continue;

    const uploadedRaw = row[6];
    const uploadedAt =
      uploadedRaw instanceof Date
        ? uploadedRaw.toISOString()
        : String(uploadedRaw || new Date().toISOString());

    const mimeType = String(row[3] || 'application/octet-stream');
    const mediaType = row[4] === 'video' || mimeType.indexOf('video/') === 0 ? 'video' : 'image';
    const width = Number(row[10] || 0) || undefined;
    const height = Number(row[11] || 0) || undefined;
    const md5Checksum = String(row[12] || '').trim() || undefined;

    items.push(
      buildMediaItem_({
        id: String(row[0] || driveFileId),
        driveFileId: driveFileId,
        fileName: unescapeSheetFormula_(String(row[2] || 'archivo')),
        mimeType: mimeType,
        mediaType: mediaType,
        size: Number(row[5] || 0),
        uploadedAt: uploadedAt,
        guestName: unescapeSheetFormula_(String(row[7] || '')),
        description: unescapeSheetFormula_(String(row[8] || '')),
        webViewLink:
          String(row[9] || '') || 'https://drive.google.com/file/d/' + driveFileId + '/view',
        width: width,
        height: height,
        md5Checksum: md5Checksum,
      })
    );
  }

  // Más recientes primero
  items.sort(function (a, b) {
    return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
  });

  return items;
}

function buildMediaItem_(raw) {
  const fileId = raw.driveFileId;
  const width = Number(raw.width || 0) || undefined;
  const height = Number(raw.height || 0) || undefined;
  let orientation = undefined;
  if (width && height) {
    const ratio = width / height;
    if (ratio > 1.15) orientation = 'landscape';
    else if (ratio < 0.88) orientation = 'portrait';
    else orientation = 'square';
  }

  return {
    id: raw.id,
    driveFileId: fileId,
    fileName: raw.fileName,
    mimeType: raw.mimeType,
    mediaType: raw.mediaType,
    size: Number(raw.size || 0),
    uploadedAt: raw.uploadedAt,
    guestName: raw.guestName || '',
    description: raw.description || '',
    thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w800',
    fullImageUrl: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w2048',
    previewUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/preview',
    downloadUrl: 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(fileId),
    webViewLink: raw.webViewLink,
    width: width,
    height: height,
    orientation: orientation,
    md5Checksum: raw.md5Checksum || undefined,
  };
}

function computeStats_(items) {
  let totalPhotos = 0;
  let totalVideos = 0;
  let totalSizeBytes = 0;
  const guestSet = {};

  items.forEach(function (item) {
    if (item.mediaType === 'video') {
      totalVideos++;
    } else {
      totalPhotos++;
    }
    totalSizeBytes += Number(item.size || 0);

    const normalizedGuest = String(item.guestName || '').trim();
    if (normalizedGuest) {
      guestSet[normalizedGuest.toLowerCase()] = normalizedGuest;
    }
  });

  const guestNames = Object.keys(guestSet)
    .map(function (key) {
      return guestSet[key];
    })
    .sort(function (a, b) {
      return a.localeCompare(b, 'es');
    });

  return {
    totalFiles: items.length,
    totalPhotos: totalPhotos,
    totalVideos: totalVideos,
    totalSizeBytes: totalSizeBytes,
    uniqueGuests: guestNames.length,
    guestNames: guestNames,
  };
}

/* ============================================================================
 * GOOGLE DRIVE REST API v3 HELPERS
 * ============================================================================ */

function driveApiRequest_(url, method, bodyObj) {
  const options = {
    method: method || 'get',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    },
    muteHttpExceptions: true,
  };

  if (bodyObj !== undefined) {
    options.contentType = 'application/json; charset=UTF-8';
    options.payload = JSON.stringify(bodyObj);
  }

  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();
  const text = response.getContentText();

  if (code < 200 || code >= 300) {
    throw createAppError_(
      'Error al comunicarse con Google Drive (HTTP ' + code + ').',
      'DRIVE_API_ERROR'
    );
  }

  return text ? JSON.parse(text) : {};
}

function grantPublicReadPermission_(driveFileId) {
  const url =
    'https://www.googleapis.com/drive/v3/files/' +
    encodeURIComponent(driveFileId) +
    '/permissions';
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    },
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
    muteHttpExceptions: true,
  });

  const code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    Logger.log('Advertencia al asignar permiso público al archivo ' + driveFileId + ': HTTP ' + code);
  }
}

function safeDeleteDriveFile_(driveFileId, permanentDelete) {
  const baseUrl = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(driveFileId);
  const options = {
    method: permanentDelete ? 'delete' : 'patch',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    },
    muteHttpExceptions: true,
  };

  if (!permanentDelete) {
    options.contentType = 'application/json; charset=UTF-8';
    options.payload = JSON.stringify({ trashed: true });
  }

  const response = UrlFetchApp.fetch(baseUrl, options);
  const code = response.getResponseCode();

  // 404 significa que ya no existe en Drive; consideramos la eliminación exitosa.
  if (code === 404 || (code >= 200 && code < 300)) {
    return;
  }

  throw createAppError_(
    'No se pudo eliminar el archivo de Google Drive (HTTP ' + code + ').',
    'DRIVE_DELETE_FAILED'
  );
}

function listAllDriveFolderFiles_(folderId) {
  const files = [];
  let pageToken = '';

  do {
    const query =
      "'" +
      folderId.replace(/'/g, "\\'") +
      "' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'";
    let url =
      'https://www.googleapis.com/drive/v3/files?pageSize=200' +
      '&fields=nextPageToken,files(id,name,mimeType,size,createdTime,webViewLink,md5Checksum,imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height))' +
      '&q=' +
      encodeURIComponent(query);

    if (pageToken) {
      url += '&pageToken=' + encodeURIComponent(pageToken);
    }

    const res = driveApiRequest_(url, 'get');
    if (Array.isArray(res.files)) {
      Array.prototype.push.apply(files, res.files);
    }
    pageToken = res.nextPageToken || '';
  } while (pageToken);

  return files;
}

/* ============================================================================
 * VALIDACIÓN, SEGURIDAD Y UTILIDADES
 * ============================================================================ */

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  const folderId = String(props.getProperty('DRIVE_FOLDER_ID') || '').trim();
  const adminCode = String(props.getProperty('ADMIN_CODE') || '').trim();

  if (!folderId) {
    throw createAppError_(
      'Falta configurar DRIVE_FOLDER_ID en las Propiedades del script.',
      'MISCONFIGURED_BACKEND'
    );
  }
  if (!adminCode) {
    throw createAppError_(
      'Falta configurar ADMIN_CODE en las Propiedades del script.',
      'MISCONFIGURED_BACKEND'
    );
  }

  const allowedOriginsRaw = String(props.getProperty('ALLOWED_ORIGINS') || '').trim();
  const allowedOrigins = allowedOriginsRaw
    ? allowedOriginsRaw.split(',').map(function (o) {
        return o.trim();
      })
    : [];

  return {
    folderId: folderId,
    adminCode: adminCode,
    metadataSheetId: String(props.getProperty('METADATA_SHEET_ID') || '').trim(),
    uploadAccessCode: String(props.getProperty('UPLOAD_ACCESS_CODE') || '').trim(),
    publicGallery: String(props.getProperty('PUBLIC_GALLERY') || 'true').toLowerCase() !== 'false',
    makeFilesPublicView:
      String(props.getProperty('MAKE_FILES_PUBLIC_VIEW') || 'true').toLowerCase() !== 'false',
    maxImageMb: Math.max(1, parseInt(props.getProperty('MAX_IMAGE_MB') || '30', 10) || 30),
    maxVideoMb: Math.max(1, parseInt(props.getProperty('MAX_VIDEO_MB') || '300', 10) || 300),
    permanentDelete:
      String(props.getProperty('PERMANENT_DELETE') || 'false').toLowerCase() === 'true',
    allowedOrigins: allowedOrigins,
    rateLimitPerMinute: Math.max(
      5,
      parseInt(props.getProperty('RATE_LIMIT_PER_MINUTE') || '30', 10) || 30
    ),
  };
}

function validateIncomingFileMeta_(cfg, input) {
  const fileName = sanitizeFileName_(input.fileName);
  if (!fileName) {
    throw createAppError_('Nombre de archivo inválido.', 'INVALID_FILE_NAME');
  }

  const ext = getFileExtension_(fileName);
  const mimeType = normalizeMimeType_(input.mimeType, fileName);
  const mediaType = getMediaType_(mimeType);

  if (!mediaType || (ext && ALLOWED_EXTENSIONS.indexOf(ext) === -1)) {
    throw createAppError_(
      'Formato no permitido (' + fileName + '). Solo se admiten fotos y videos.',
      'INVALID_FILE_TYPE'
    );
  }

  const fileSize = Number(input.fileSize || 0);
  if (!isFinite(fileSize) || fileSize <= 0) {
    throw createAppError_('El archivo está vacío o dañado.', 'INVALID_FILE_SIZE');
  }

  const limitMb = mediaType === 'video' ? cfg.maxVideoMb : cfg.maxImageMb;
  if (fileSize > limitMb * 1024 * 1024) {
    throw createAppError_(
      'El archivo "' + fileName + '" supera el límite permitido de ' + limitMb + ' MB.',
      'FILE_TOO_LARGE'
    );
  }

  return {
    fileName: fileName,
    mimeType: mimeType,
    mediaType: mediaType,
    fileSize: fileSize,
    guestName: sanitizeText_(input.guestName, MAX_GUEST_NAME_LEN),
    description: sanitizeText_(input.description, MAX_DESCRIPTION_LEN),
  };
}

function assertAdminCode_(cfg, providedCode) {
  const candidate = String(providedCode || '').trim();
  if (!candidate || !constantTimeEquals_(candidate, cfg.adminCode)) {
    throw createAppError_('Código de acceso incorrecto.', 'UNAUTHORIZED');
  }
}

function validateUploadAccessCode_(cfg, providedCode) {
  if (!cfg.uploadAccessCode) return;
  const candidate = String(providedCode || '').trim();
  if (!candidate || !constantTimeEquals_(candidate, cfg.uploadAccessCode)) {
    throw createAppError_(
      'El código de invitación del evento no es válido.',
      'INVALID_EVENT_CODE'
    );
  }
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Protección básica contra abuso usando CacheService por minuto global.
 * Ideal para eventos pequeños (~10-50 personas) sin base de datos externa.
 */
function enforceRateLimit_(cfg) {
  const cache = CacheService.getScriptCache();
  const minuteBucket = Math.floor(Date.now() / 60000);
  const key = 'upload_rate_' + minuteBucket;
  const current = parseInt(cache.get(key) || '0', 10) || 0;

  if (current >= cfg.rateLimitPerMinute) {
    throw createAppError_(
      'Hay demasiadas subidas en este momento. Espera unos segundos e inténtalo de nuevo.',
      'RATE_LIMITED'
    );
  }

  cache.put(key, String(current + 1), 70);
}

function resolveAllowedOrigin_(cfg, requestedOrigin) {
  const origin = String(requestedOrigin || '').trim();
  if (!origin || !/^https?:\/\/[^/\s]+$/i.test(origin)) {
    return '';
  }
  if (cfg.allowedOrigins.length > 0 && cfg.allowedOrigins.indexOf(origin) === -1) {
    throw createAppError_('Origen de solicitud no autorizado.', 'ORIGIN_NOT_ALLOWED');
  }
  return origin;
}

function sanitizeFileName_(rawName) {
  const cleaned = String(rawName || '')
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > 180 ? cleaned.slice(0, 180) : cleaned;
}

function sanitizeText_(rawText, maxLen) {
  const cleaned = String(rawText || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function getFileExtension_(fileName) {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

function normalizeMimeType_(mimeType, fileName) {
  const cleanMime = String(mimeType || '').trim().toLowerCase();
  if (
    cleanMime &&
    cleanMime !== 'application/octet-stream' &&
    ALLOWED_MIME_PREFIXES.some(function (p) {
      return cleanMime.indexOf(p) === 0;
    })
  ) {
    return cleanMime;
  }

  const ext = getFileExtension_(fileName || '');
  const map = {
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

  return map[ext] || cleanMime || 'application/octet-stream';
}

function getMediaType_(mimeType) {
  if (mimeType.indexOf('image/') === 0) return 'image';
  if (mimeType.indexOf('video/') === 0) return 'video';
  return null;
}

function buildDriveDescription_(guestName, description) {
  const parts = [];
  if (guestName) parts.push('Invitado: ' + guestName);
  if (description) parts.push('Nota: ' + description);
  return parts.join(' | ');
}

/**
 * Evita inyección de fórmulas (=, +, -, @) en Google Sheets.
 */
function escapeSheetFormula_(value) {
  const str = String(value || '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function unescapeSheetFormula_(value) {
  const str = String(value || '');
  if (str.length > 1 && str[0] === "'" && /^[=+\-@\t\r]/.test(str[1])) {
    return str.slice(1);
  }
  return str;
}

function createAppError_(message, code) {
  const err = new Error(message);
  err.code = code || 'APP_ERROR';
  return err;
}

function errorResponse_(err) {
  return jsonResponse_({
    ok: false,
    error: (err && err.message) || 'Ocurrió un error inesperado en el servidor.',
    code: (err && err.code) || 'INTERNAL_ERROR',
  });
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/* ============================================================================
 * PERSONALIZACIÓN DEL EVENTO (getEventConfig / saveEventConfig)
 * Guardada en la pestaña "EventConfig" del Google Sheet privado del dueño.
 * ============================================================================ */

const ALLOWED_THEMES = ['minimal-light', 'elegant-dark', 'warm', 'corporate'];
const ALLOWED_FONTS = ['editorial', 'modern', 'classic'];
const ALLOWED_LOGO_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB máximo para el logo del club/evento

function getOrCreateEventConfigSheet_(cfg) {
  const spreadsheet = getOrCreateSpreadsheet_(cfg);
  let sheet = spreadsheet.getSheetByName(EVENT_CONFIG_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EVENT_CONFIG_SHEET_NAME);
    sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readRawEventConfig_(cfg) {
  const sheet = getOrCreateEventConfigSheet_(cfg);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return {};

  const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const data = {};
  for (let i = 0; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim();
    if (!key) continue;
    data[key] = unescapeSheetFormula_(String(rows[i][1] || ''));
  }
  return data;
}

function handleGetEventConfig_() {
  const cfg = getConfig_();
  const raw = readRawEventConfig_(cfg);

  const publicGallery =
    raw.publicGallery !== undefined && raw.publicGallery !== ''
      ? raw.publicGallery !== 'false'
      : cfg.publicGallery;

  const requireEventCode = Boolean(cfg.uploadAccessCode);

  const config = {
    clubName: raw.clubName || '',
    logoUrl: isSafeLogoUrl_(raw.logoUrl) ? raw.logoUrl : '',
    eventTitle: raw.eventTitle || '',
    eventSubtitle: raw.eventSubtitle || '',
    eventDate: raw.eventDate || '',
    welcomeText: raw.welcomeText || '',
    theme: ALLOWED_THEMES.indexOf(raw.theme) >= 0 ? raw.theme : 'minimal-light',
    primaryColor: isValidHexColor_(raw.primaryColor) ? raw.primaryColor : '#1C1917',
    accentColor: isValidHexColor_(raw.accentColor) ? raw.accentColor : '#92400E',
    backgroundColor: isValidHexColor_(raw.backgroundColor) ? raw.backgroundColor : '#FAFAF8',
    fontFamily: ALLOWED_FONTS.indexOf(raw.fontFamily) >= 0 ? raw.fontFamily : 'editorial',
    publicGallery: publicGallery,
    requireEventCode: requireEventCode,
    successMessage: raw.successMessage || '',
    guestNamePlaceholder: raw.guestNamePlaceholder || '',
    uploadButtonText: raw.uploadButtonText || '',
    updatedAt: raw.updatedAt || '',
  };

  return {
    ok: true,
    config: config,
    limits: {
      maxImageMb: cfg.maxImageMb,
      maxVideoMb: cfg.maxVideoMb,
    },
  };
}

function handleSaveEventConfig_(payload) {
  const cfg = getConfig_();
  // Validación obligatoria con el sistema de autenticación de admin existente
  assertAdminCode_(cfg, payload.adminCode);

  const incoming = payload.config || {};
  const props = PropertiesService.getScriptProperties();

  // 1. Validar tema, tipografía y colores HEX
  const theme = String(incoming.theme || 'minimal-light').trim();
  if (ALLOWED_THEMES.indexOf(theme) === -1) {
    throw createAppError_('Tema seleccionado no válido.', 'INVALID_THEME');
  }

  const fontFamily = String(incoming.fontFamily || 'editorial').trim();
  if (ALLOWED_FONTS.indexOf(fontFamily) === -1) {
    throw createAppError_('Tipografía seleccionada no válida.', 'INVALID_FONT');
  }

  const primaryColor = validateHexOrThrow_(incoming.primaryColor, 'color primario');
  const accentColor = validateHexOrThrow_(incoming.accentColor, 'color de acento');
  const backgroundColor = validateHexOrThrow_(incoming.backgroundColor, 'color de fondo');

  // 2. Validar URL de logo o procesar subida directa de imagen de logo a Drive
  let logoUrl = String(incoming.logoUrl || '').trim();
  if (payload.logoUpload && payload.logoUpload.base64Data) {
    logoUrl = saveEventLogoToDrive_(payload.logoUpload);
  } else if (logoUrl && !isSafeLogoUrl_(logoUrl)) {
    throw createAppError_(
      'La URL del logo debe comenzar por https:// y ser una dirección válida.',
      'INVALID_LOGO_URL'
    );
  }

  // 3. Sincronizar PUBLIC_GALLERY y UPLOAD_ACCESS_CODE en Propiedades del Script
  const publicGallery = incoming.publicGallery !== false;
  props.setProperty('PUBLIC_GALLERY', publicGallery ? 'true' : 'false');

  const requireEventCode = Boolean(incoming.requireEventCode);
  if (!requireEventCode) {
    props.deleteProperty('UPLOAD_ACCESS_CODE');
  } else {
    const newAccessCode = sanitizeText_(payload.uploadAccessCode || '', 64);
    if (newAccessCode) {
      props.setProperty('UPLOAD_ACCESS_CODE', newAccessCode);
    } else if (!cfg.uploadAccessCode) {
      throw createAppError_(
        'Debes indicar un código de acceso para invitados al activar esta opción.',
        'MISSING_EVENT_CODE'
      );
    }
  }

  // 4. Guardar configuración sanitizada en la hoja EventConfig bajo LockService
  const sanitizedEntries = [
    ['clubName', sanitizeText_(incoming.clubName, 100)],
    ['logoUrl', logoUrl],
    ['eventTitle', sanitizeText_(incoming.eventTitle, 120)],
    ['eventSubtitle', sanitizeText_(incoming.eventSubtitle, 240)],
    ['eventDate', sanitizeText_(incoming.eventDate, 80)],
    ['welcomeText', sanitizeText_(incoming.welcomeText, 500)],
    ['theme', theme],
    ['primaryColor', primaryColor],
    ['accentColor', accentColor],
    ['backgroundColor', backgroundColor],
    ['fontFamily', fontFamily],
    ['publicGallery', publicGallery ? 'true' : 'false'],
    ['successMessage', sanitizeText_(incoming.successMessage, 160)],
    ['guestNamePlaceholder', sanitizeText_(incoming.guestNamePlaceholder, 100)],
    ['uploadButtonText', sanitizeText_(incoming.uploadButtonText, 60)],
    ['updatedAt', new Date().toISOString()],
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getOrCreateEventConfigSheet_(cfg);
    sheet.clearContents();
    const rows = [['key', 'value']].concat(
      sanitizedEntries.map(function (entry) {
        return [entry[0], escapeSheetFormula_(entry[1])];
      })
    );
    sheet.getRange(1, 1, rows.length, 2).setValues(rows);
    sheet.setFrozenRows(1);
  } finally {
    lock.releaseLock();
  }

  return handleGetEventConfig_();
}

function saveEventLogoToDrive_(logoUpload) {
  const mimeType = String(logoUpload.mimeType || '').trim().toLowerCase();
  if (ALLOWED_LOGO_MIMES.indexOf(mimeType) === -1) {
    throw createAppError_(
      'El logo debe ser una imagen PNG, JPG, WEBP o GIF (no se permite SVG por seguridad).',
      'INVALID_LOGO_TYPE'
    );
  }

  const bytes = Utilities.base64Decode(String(logoUpload.base64Data || ''));
  if (!bytes || bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) {
    throw createAppError_(
      'El archivo de logo debe pesar menos de 2 MB.',
      'LOGO_TOO_LARGE'
    );
  }

  const safeName = 'EventGallery_Logo_' + Date.now() + '.' + (mimeType.split('/')[1] || 'png');
  const blob = Utilities.newBlob(bytes, mimeType, safeName);
  // Se guarda en el root privado (fuera de la carpeta de fotos del evento)
  const file = DriveApp.createFile(blob);
  const fileId = file.getId();
  grantPublicReadPermission_(fileId);
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w400';
}

function isValidHexColor_(value) {
  return /^#[0-9A-Fa-f]{6}$/.test(String(value || '').trim());
}

function validateHexOrThrow_(value, label) {
  const trimmed = String(value || '').trim();
  if (!isValidHexColor_(trimmed)) {
    throw createAppError_(
      'Formato de ' + label + ' inválido. Usa hexadecimal #RRGGBB.',
      'INVALID_COLOR'
    );
  }
  return trimmed.toUpperCase();
}

function isSafeLogoUrl_(value) {
  const str = String(value || '').trim();
  if (!str) return false;
  if (str.length > 1000) return false;
  return /^https:\/\/[^\s"'<>]+$/i.test(str);
}

function extractMediaDimensions_(driveFile, fallbackWidth, fallbackHeight) {
  let width = 0;
  let height = 0;

  if (driveFile && driveFile.imageMediaMetadata) {
    const meta = driveFile.imageMediaMetadata;
    width = Number(meta.width || 0);
    height = Number(meta.height || 0);
    const rotation = Number(meta.rotation || 0);
    if (rotation === 90 || rotation === 270) {
      const tmp = width;
      width = height;
      height = tmp;
    }
  } else if (driveFile && driveFile.videoMediaMetadata) {
    width = Number(driveFile.videoMediaMetadata.width || 0);
    height = Number(driveFile.videoMediaMetadata.height || 0);
  }

  if ((!width || !height) && Number(fallbackWidth) > 0 && Number(fallbackHeight) > 0) {
    width = Math.round(Number(fallbackWidth));
    height = Math.round(Number(fallbackHeight));
  }

  return {
    width: width > 0 ? width : 0,
    height: height > 0 ? height : 0,
  };
}


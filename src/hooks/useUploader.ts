import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_CONFIG } from '../config/env';
import { ApiError, uploadMediaFileResumable } from '../services/api';
import type { MediaItem, UploadMetadata, UploadTask } from '../types/media';
import { validateMediaFile } from '../utils/validation';

const MAX_CONCURRENT_UPLOADS = 3;
const STORAGE_SESSIONS_KEY = 'event_gallery_upload_sessions_v1';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 días (validez del sessionUri de Google Drive)

interface PersistedUploadTask {
  localId: string;
  fingerprint: string;
  fileName: string;
  mimeType: string;
  mediaType: 'image' | 'video';
  size: number;
  lastModified: number;
  sessionUri: string | null;
  status: 'pending' | 'paused' | 'failed';
  progress: number;
  uploadedBytes: number;
  error?: string;
  isValidationError?: boolean;
  updatedAt: number;
}

function buildFileFingerprint(file: File): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

function loadPersistedTasks(): UploadTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PersistedUploadTask[];
    if (!Array.isArray(parsed)) return [];

    const now = Date.now();
    return parsed
      .filter((entry) => entry && entry.fileName && now - (entry.updatedAt || 0) < SESSION_MAX_AGE_MS)
      .map((entry) => ({
        localId: entry.localId,
        fingerprint: entry.fingerprint,
        file: null,
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        mediaType: entry.mediaType,
        size: entry.size,
        lastModified: entry.lastModified,
        sessionUri: entry.sessionUri || null,
        status: entry.status === 'failed' ? 'failed' : 'paused',
        progress: Number(entry.progress || 0),
        uploadedBytes: Number(entry.uploadedBytes || 0),
        error: entry.error,
        isValidationError: Boolean(entry.isValidationError),
        needsFileReattach: !entry.isValidationError,
        updatedAt: entry.updatedAt || now,
      }));
  } catch {
    return [];
  }
}

function persistTasksToStorage(tasks: UploadTask[]): void {
  try {
    const serializable: PersistedUploadTask[] = tasks
      .filter((task) => task.status !== 'success')
      .map((task) => ({
        localId: task.localId,
        fingerprint: task.fingerprint,
        fileName: task.fileName,
        mimeType: task.mimeType,
        mediaType: task.mediaType,
        size: task.size,
        lastModified: task.lastModified,
        sessionUri: task.sessionUri,
        status:
          task.status === 'uploading'
            ? 'paused'
            : task.status === 'failed'
            ? 'failed'
            : task.status === 'paused'
            ? 'paused'
            : 'pending',
        progress: task.progress,
        uploadedBytes: task.uploadedBytes,
        error: task.error,
        isValidationError: task.isValidationError,
        updatedAt: task.updatedAt,
      }));

    if (serializable.length === 0) {
      localStorage.removeItem(STORAGE_SESSIONS_KEY);
    } else {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(serializable));
    }
  } catch {
    // Ignorar errores de cuota en modo privado
  }
}

export function useUploader(
  limits?: { maxImageMb: number; maxVideoMb: number },
  onFileUploaded?: (item: MediaItem) => void
) {
  const [tasks, setTasks] = useState<UploadTask[]>(() => loadPersistedTasks());
  const [completedSessionCount, setCompletedSessionCount] = useState(0);

  const tasksRef = useRef<UploadTask[]>(tasks);
  tasksRef.current = tasks;

  const abortControllersRef = useRef<Map<string, () => void>>(new Map());
  const activeIdsRef = useRef<Set<string>>(new Set());
  const metadataRef = useRef<UploadMetadata>({ guestName: '', description: '', eventCode: '' });
  const autoScheduleRef = useRef<boolean>(false);
  const onFileUploadedRef = useRef(onFileUploaded);
  onFileUploadedRef.current = onFileUploaded;

  const effectiveLimits = useMemo(
    () => ({
      maxImageMb: limits?.maxImageMb ?? APP_CONFIG.maxImageMb,
      maxVideoMb: limits?.maxVideoMb ?? APP_CONFIG.maxVideoMb,
    }),
    [limits?.maxImageMb, limits?.maxVideoMb]
  );

  // Persistir sessionUri y progreso en localStorage ante cualquier cambio relevante
  useEffect(() => {
    persistTasksToStorage(tasks);
  }, [tasks]);

  // Reflejar estado actualizado cuando el usuario regresa de otra app en móvil
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setTasks((prev) => [...prev]);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const updateTask = useCallback(
    (localId: string, updater: (task: UploadTask) => UploadTask) => {
      setTasks((prev) =>
        prev.map((task) => (task.localId === localId ? updater(task) : task))
      );
    },
    []
  );

  const scheduleNextRef = useRef<() => void>(() => {});

  const runSingleTask = useCallback(
    async (localId: string, metadataOverride?: UploadMetadata) => {
      const target = tasksRef.current.find((t) => t.localId === localId);
      if (!target) return;
      if (activeIdsRef.current.has(localId)) return;
      if (target.isValidationError || !target.file) return;

      const meta = metadataOverride || metadataRef.current;
      activeIdsRef.current.add(localId);

      updateTask(localId, (t) => ({
        ...t,
        status: 'uploading',
        error: undefined,
        updatedAt: Date.now(),
      }));

      try {
        const uploadedItem = await uploadMediaFileResumable(target.file, meta, {
          existingSessionUri: target.sessionUri,
          demoStartProgress: target.progress,
          onSessionUri: (uri) => {
            updateTask(localId, (t) => ({
              ...t,
              sessionUri: uri,
              updatedAt: Date.now(),
            }));
          },
          onProgress: (percent, uploadedBytes) => {
            updateTask(localId, (t) => ({
              ...t,
              progress: Math.max(t.progress, percent),
              uploadedBytes: Math.max(t.uploadedBytes, uploadedBytes),
              updatedAt: Date.now(),
            }));
          },
          onRegisterAbort: (abortFn) => {
            abortControllersRef.current.set(localId, abortFn);
          },
        });

        abortControllersRef.current.delete(localId);
        activeIdsRef.current.delete(localId);

        updateTask(localId, (t) => ({
          ...t,
          status: 'success',
          progress: 100,
          uploadedBytes: t.size,
          error: undefined,
          uploadedItem,
          updatedAt: Date.now(),
        }));

        setCompletedSessionCount((c) => c + 1);
        onFileUploadedRef.current?.(uploadedItem);
      } catch (err) {
        abortControllersRef.current.delete(localId);
        activeIdsRef.current.delete(localId);

        const isPaused =
          (err instanceof ApiError && err.code === 'UPLOAD_PAUSED') ||
          (err instanceof DOMException && err.name === 'AbortError');

        if (isPaused) {
          updateTask(localId, (t) => ({
            ...t,
            status: 'paused',
            error: undefined,
            updatedAt: Date.now(),
          }));
        } else {
          const message =
            err instanceof Error
              ? err.message
              : 'La subida se interrumpió. Pulsa Reanudar para continuar.';
          updateTask(localId, (t) => ({
            ...t,
            status: 'failed',
            error: message,
            updatedAt: Date.now(),
          }));
        }
      } finally {
        if (autoScheduleRef.current) {
          scheduleNextRef.current();
        }
      }
    },
    [updateTask]
  );

  const scheduleNext = useCallback(() => {
    const availableSlots = MAX_CONCURRENT_UPLOADS - activeIdsRef.current.size;
    if (availableSlots <= 0) return;

    const candidates = tasksRef.current
      .filter(
        (t) =>
          (t.status === 'pending' || t.status === 'paused') &&
          !t.isValidationError &&
          Boolean(t.file) &&
          !activeIdsRef.current.has(t.localId)
      )
      .slice(0, availableSlots);

    if (candidates.length === 0 && activeIdsRef.current.size === 0) {
      autoScheduleRef.current = false;
      return;
    }

    candidates.forEach((candidate) => {
      void runSingleTask(candidate.localId);
    });
  }, [runSingleTask]);

  scheduleNextRef.current = scheduleNext;

  /**
   * Agrega cualquier cantidad de archivos sin límite total (70, 100+).
   * Si algún archivo coincide por huella con una sesión restaurada de localStorage,
   * reconecta el File conservando su sessionUri y progreso previo.
   */
  const addFiles = useCallback(
    (incomingFiles: FileList | File[]) => {
      const filesArray = Array.from(incomingFiles);
      if (filesArray.length === 0) return;

      setTasks((prev) => {
        const next = [...prev];
        const now = Date.now();

        for (const file of filesArray) {
          const fingerprint = buildFileFingerprint(file);
          const check = validateMediaFile(file, effectiveLimits);

          // Reconectar sesión restaurada tras recargar la página si coincide el archivo
          const restoredIndex = next.findIndex(
            (item) => item.fingerprint === fingerprint && item.needsFileReattach
          );

          if (restoredIndex >= 0) {
            const existing = next[restoredIndex];
            next[restoredIndex] = {
              ...existing,
              file,
              needsFileReattach: false,
              status: check.valid ? 'paused' : 'failed',
              error: check.valid ? undefined : check.error,
              isValidationError: !check.valid,
              updatedAt: now,
            };
            continue;
          }

          next.push({
            localId: `${now}-${Math.random().toString(36).slice(2, 9)}`,
            fingerprint,
            file,
            fileName: file.name,
            mimeType: check.mimeType,
            mediaType: check.mediaType || (check.mimeType.startsWith('video/') ? 'video' : 'image'),
            size: file.size,
            lastModified: file.lastModified,
            sessionUri: null,
            status: check.valid ? 'pending' : 'failed',
            progress: 0,
            uploadedBytes: 0,
            error: check.error,
            isValidationError: !check.valid,
            needsFileReattach: false,
            updatedAt: now,
          });
        }

        return next;
      });
    },
    [effectiveLimits]
  );

  /**
   * Pausa únicamente el archivo indicado sin afectar a los demás.
   */
  const pauseTask = useCallback(
    (localId: string) => {
      const abort = abortControllersRef.current.get(localId);
      if (abort) {
        abort();
      } else {
        updateTask(localId, (t) =>
          t.status === 'pending' ? { ...t, status: 'paused', updatedAt: Date.now() } : t
        );
      }
    },
    [updateTask]
  );

  /**
   * Reanuda o reintenta únicamente el archivo indicado usando su sessionUri guardado,
   * sin afectar al resto de la cola.
   */
  const resumeTask = useCallback(
    (localId: string, metadata?: UploadMetadata) => {
      if (metadata) metadataRef.current = metadata;
      const target = tasksRef.current.find((t) => t.localId === localId);
      if (!target || target.isValidationError || !target.file) return;
      void runSingleTask(localId, metadataRef.current);
    },
    [runSingleTask]
  );

  /**
   * Elimina un archivo individual de la cola (abortándolo primero si estaba subiendo)
   * sin afectar a ningún otro archivo.
   */
  const removeTask = useCallback((localId: string) => {
    const abort = abortControllersRef.current.get(localId);
    if (abort) {
      abort();
      abortControllersRef.current.delete(localId);
    }
    activeIdsRef.current.delete(localId);
    setTasks((prev) => prev.filter((item) => item.localId !== localId));
  }, []);

  /**
   * Inicia o reanuda todos los archivos pending/paused con concurrencia máxima 3.
   */
  const startOrResumeAll = useCallback(
    (metadata: UploadMetadata) => {
      metadataRef.current = metadata;
      autoScheduleRef.current = true;
      scheduleNext();
    },
    [scheduleNext]
  );

  /**
   * Reintenta en un solo clic todos los archivos fallidos recuperables (no errores de tamaño/formato).
   */
  const retryFailedTasks = useCallback(
    (metadata: UploadMetadata) => {
      metadataRef.current = metadata;
      setTasks((prev) =>
        prev.map((task) =>
          task.status === 'failed' && !task.isValidationError && task.file
            ? { ...task, status: 'pending', error: undefined, updatedAt: Date.now() }
            : task
        )
      );
      autoScheduleRef.current = true;
      window.setTimeout(() => scheduleNextRef.current(), 0);
    },
    []
  );

  const clearCompleted = useCallback(() => {
    setTasks((prev) => prev.filter((t) => t.status !== 'success'));
  }, []);

  const clearAll = useCallback(() => {
    abortControllersRef.current.forEach((abort) => abort());
    abortControllersRef.current.clear();
    activeIdsRef.current.clear();
    autoScheduleRef.current = false;
    setTasks([]);
    setCompletedSessionCount(0);
    try {
      localStorage.removeItem(STORAGE_SESSIONS_KEY);
    } catch {
      // Ignorar
    }
  }, []);

  const summary = useMemo(() => {
    const total = tasks.length;
    const uploading = tasks.filter((t) => t.status === 'uploading').length;
    const pending = tasks.filter((t) => t.status === 'pending').length;
    const paused = tasks.filter((t) => t.status === 'paused').length;
    const failed = tasks.filter((t) => t.status === 'failed').length;
    const retryableFailed = tasks.filter(
      (t) => t.status === 'failed' && !t.isValidationError && Boolean(t.file)
    ).length;
    const validationErrors = tasks.filter((t) => t.isValidationError).length;
    const success = tasks.filter((t) => t.status === 'success').length;
    const needsReattach = tasks.filter((t) => t.needsFileReattach).length;

    const pendingToUpload = tasks.filter(
      (t) =>
        (t.status === 'pending' || t.status === 'paused') &&
        !t.isValidationError &&
        Boolean(t.file)
    ).length;

    const remainingCount = pending + paused + uploading;
    const validTasks = tasks.filter((t) => !t.isValidationError);
    const totalProgressSum = validTasks.reduce(
      (acc, t) => acc + (t.status === 'success' ? 100 : t.progress),
      0
    );
    const overallProgress =
      validTasks.length > 0 ? Math.round(totalProgressSum / validTasks.length) : 0;

    const isUploading = uploading > 0;
    const hasPausedOrInterrupted = paused > 0 || retryableFailed > 0;
    const allFinishedSuccessfully = total > 0 && success === total;

    return {
      total,
      uploading,
      pending,
      paused,
      failed,
      retryableFailed,
      validationErrors,
      success,
      needsReattach,
      pendingToUpload,
      remainingCount,
      overallProgress,
      isUploading,
      hasPausedOrInterrupted,
      allFinishedSuccessfully,
    };
  }, [tasks]);

  return {
    tasks,
    isUploading: summary.isUploading,
    completedSessionCount,
    summary,
    addFiles,
    pauseTask,
    resumeTask,
    removeTask,
    startOrResumeAll,
    retryFailedTasks,
    clearCompleted,
    clearAll,
  };
}

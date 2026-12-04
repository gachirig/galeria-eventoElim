import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_CONFIG } from '../config/env';
import { uploadMediaFile } from '../services/api';
import type { MediaItem, UploadMetadata, UploadQueueItem } from '../types/media';
import { validateMediaFile } from '../utils/validation';

const CONCURRENT_UPLOADS = 2;

export function useUploader(limits?: { maxImageMb: number; maxVideoMb: number }) {
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const [completedBatchCount, setCompletedBatchCount] = useState(0);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const effectiveLimits = useMemo(
    () => ({
      maxImageMb: limits?.maxImageMb ?? APP_CONFIG.maxImageMb,
      maxVideoMb: limits?.maxVideoMb ?? APP_CONFIG.maxVideoMb,
    }),
    [limits?.maxImageMb, limits?.maxVideoMb]
  );

  // Limpiar object URLs al desmontar para evitar fugas de memoria en móviles
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const addFiles = useCallback(
    (incomingFiles: FileList | File[]) => {
      const filesArray = Array.from(incomingFiles);
      if (filesArray.length === 0) return;

      setBatchWarning(null);
      setCompletedBatchCount(0);

      setQueue((prev) => {
        const remainingSlots = APP_CONFIG.maxFilesPerBatch - prev.length;
        if (remainingSlots <= 0) {
          setBatchWarning(
            `Puedes seleccionar hasta ${APP_CONFIG.maxFilesPerBatch} archivos por tanda. Sube estos primero y luego agrega más.`
          );
          return prev;
        }

        const acceptedSlice = filesArray.slice(0, remainingSlots);
        if (filesArray.length > remainingSlots) {
          setBatchWarning(
            `Se agregaron ${remainingSlots} archivos (máximo ${APP_CONFIG.maxFilesPerBatch} por tanda).`
          );
        }

        const newItems: UploadQueueItem[] = acceptedSlice.map((file) => {
          const check = validateMediaFile(file, effectiveLimits);
          const previewUrl = URL.createObjectURL(file);
          previewUrlsRef.current.add(previewUrl);

          return {
            localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            file,
            fileName: file.name,
            mimeType: check.mimeType,
            mediaType: check.mediaType || (check.mimeType.startsWith('video/') ? 'video' : 'image'),
            size: file.size,
            previewUrl,
            status: check.valid ? 'pending' : 'error',
            progress: 0,
            errorMessage: check.error,
          };
        });

        return [...prev, ...newItems];
      });
    },
    [effectiveLimits]
  );

  const removeItem = useCallback((localId: string) => {
    setQueue((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.localId !== localId);
    });
  }, []);

  const clearAll = useCallback(() => {
    setQueue((prev) => {
      prev.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
        previewUrlsRef.current.delete(item.previewUrl);
      });
      return [];
    });
    setBatchWarning(null);
    setCompletedBatchCount(0);
  }, []);

  const resetFailedToPending = useCallback(() => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.status !== 'error') return item;
        const recheck = validateMediaFile(item.file, effectiveLimits);
        if (!recheck.valid) return item;
        return { ...item, status: 'pending', progress: 0, errorMessage: undefined };
      })
    );
  }, [effectiveLimits]);

  const startUpload = useCallback(
    async (
      metadata: UploadMetadata,
      onComplete?: (uploadedItems: MediaItem[]) => void
    ): Promise<MediaItem[]> => {
      const eligible = queue.filter((item) => {
        if (item.status === 'pending') return true;
        if (item.status === 'error') {
          return validateMediaFile(item.file, effectiveLimits).valid;
        }
        return false;
      });

      if (eligible.length === 0 || isUploading) return [];

      setIsUploading(true);
      setBatchWarning(null);

      // Reiniciar estado de los reintentables
      const eligibleIds = new Set(eligible.map((e) => e.localId));
      setQueue((prev) =>
        prev.map((item) =>
          eligibleIds.has(item.localId)
            ? { ...item, status: 'pending', progress: 0, errorMessage: undefined }
            : item
        )
      );

      const uploadedResults: MediaItem[] = [];
      let cursor = 0;

      const worker = async () => {
        while (cursor < eligible.length) {
          const current = eligible[cursor++];

          setQueue((prev) =>
            prev.map((item) =>
              item.localId === current.localId
                ? { ...item, status: 'uploading', progress: 2, errorMessage: undefined }
                : item
            )
          );

          try {
            const uploadedItem = await uploadMediaFile(
              current.file,
              metadata,
              (percent) => {
                setQueue((prev) =>
                  prev.map((item) =>
                    item.localId === current.localId ? { ...item, progress: percent } : item
                  )
                );
              },
              (stage) => {
                setQueue((prev) =>
                  prev.map((item) =>
                    item.localId === current.localId ? { ...item, status: stage } : item
                  )
                );
              }
            );

            uploadedResults.push(uploadedItem);
            setQueue((prev) =>
              prev.map((item) =>
                item.localId === current.localId
                  ? { ...item, status: 'done', progress: 100, uploadedItem }
                  : item
              )
            );
          } catch (err) {
            const message =
              err instanceof Error
                ? err.message
                : 'No se pudo subir este archivo. Inténtalo nuevamente.';
            setQueue((prev) =>
              prev.map((item) =>
                item.localId === current.localId
                  ? { ...item, status: 'error', errorMessage: message }
                  : item
              )
            );
          }
        }
      };

      const workers = Array.from(
        { length: Math.min(CONCURRENT_UPLOADS, eligible.length) },
        () => worker()
      );
      await Promise.all(workers);

      setIsUploading(false);

      if (uploadedResults.length > 0) {
        setCompletedBatchCount(uploadedResults.length);
        onComplete?.(uploadedResults);
      }

      return uploadedResults;
    },
    [effectiveLimits, isUploading, queue]
  );

  const summary = useMemo(() => {
    const total = queue.length;
    const done = queue.filter((q) => q.status === 'done').length;
    const errors = queue.filter((q) => q.status === 'error').length;
    const uploadable = queue.filter(
      (q) =>
        q.status === 'pending' ||
        q.status === 'uploading' ||
        q.status === 'processing' ||
        (q.status === 'error' && validateMediaFile(q.file, effectiveLimits).valid)
    ).length;

    const activeProgressTotal = queue.reduce((acc, item) => {
      if (item.status === 'done') return acc + 100;
      if (item.status === 'uploading' || item.status === 'processing') return acc + item.progress;
      return acc;
    }, 0);

    const overallProgress = total > 0 ? Math.round(activeProgressTotal / total) : 0;
    const allFinishedSuccessfully = total > 0 && done === total;

    return {
      total,
      done,
      errors,
      uploadable,
      overallProgress,
      allFinishedSuccessfully,
    };
  }, [effectiveLimits, queue]);

  return {
    queue,
    isUploading,
    batchWarning,
    completedBatchCount,
    summary,
    addFiles,
    removeItem,
    clearAll,
    resetFailedToPending,
    startUpload,
  };
}

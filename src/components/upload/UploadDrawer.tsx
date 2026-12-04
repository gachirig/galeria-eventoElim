import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudUpload,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/env';
import { useUploader } from '../../hooks/useUploader';
import type { MediaItem } from '../../types/media';
import { ACCEPTED_MEDIA_TYPES } from '../../utils/validation';
import { UploadQueueItem } from './UploadQueueItem';
import { UploadSuccess } from './UploadSuccess';

interface UploadDrawerProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (items: MediaItem[]) => void;
  requireEventCode: boolean;
  isPublicGalleryEnabled: boolean;
  limits: { maxImageMb: number; maxVideoMb: number };
}

const STORAGE_GUEST_NAME_KEY = 'event_gallery_guest_name';

export function UploadDrawer({
  open,
  onClose,
  onUploaded,
  requireEventCode,
  isPublicGalleryEnabled,
  limits,
}: UploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [guestName, setGuestName] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_GUEST_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [description, setDescription] = useState('');
  const [eventCode, setEventCode] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const {
    queue,
    isUploading,
    batchWarning,
    completedBatchCount,
    summary,
    addFiles,
    removeItem,
    clearAll,
    startUpload,
  } = useUploader(limits);

  // Cerrar con Escape solo si no hay subida en curso
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isUploading, onClose, open]);

  // Bloquear scroll de fondo cuando el modal está abierto
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (isUploading) return;
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles, isUploading]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (requireEventCode && !eventCode.trim()) {
      setFormError('Introduce el código de invitación del evento para subir archivos.');
      return;
    }

    if (summary.uploadable === 0) {
      setFormError('Selecciona al menos una foto o video válido para continuar.');
      return;
    }

    try {
      if (guestName.trim()) {
        localStorage.setItem(STORAGE_GUEST_NAME_KEY, guestName.trim());
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }

    await startUpload(
      {
        guestName: guestName.trim(),
        description: description.trim(),
        eventCode: eventCode.trim(),
      },
      (uploadedItems) => {
        onUploaded(uploadedItems);
      }
    );
  };

  const handleUploadMore = () => {
    clearAll();
    setDescription('');
    setFormError(null);
  };

  const handleClose = () => {
    if (isUploading) return;
    if (summary.allFinishedSuccessfully) {
      clearAll();
      setDescription('');
    }
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-canvas shadow-2xl sm:rounded-3xl">
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-white px-5 py-4 sm:px-6">
          <div>
            <h2
              id="upload-modal-title"
              className="font-serif text-2xl font-medium tracking-tight text-ink"
            >
              Comparte tus recuerdos
            </h2>
            <p className="text-xs text-ink-muted">
              Fotos hasta {limits.maxImageMb} MB y videos hasta {limits.maxVideoMb} MB en calidad
              original
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            aria-label="Cerrar ventana de subida"
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-stone-100 hover:text-ink disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido con scroll */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {summary.allFinishedSuccessfully && !isUploading ? (
            <UploadSuccess
              uploadedCount={completedBatchCount || summary.done}
              isPublicGalleryEnabled={isPublicGalleryEnabled}
              onUploadMore={handleUploadMore}
              onViewGallery={handleClose}
            />
          ) : (
            <form id="guest-upload-form" onSubmit={handleSubmit} className="space-y-5">
              {/* Input oculto multi-archivo */}
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_MEDIA_TYPES}
                multiple
                onChange={handleFileChange}
                className="hidden"
              />

              {/* Zona de selección / Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isUploading) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => !isUploading && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-8 ${
                  isDragging
                    ? 'border-ink bg-stone-100'
                    : 'border-stone-300 bg-white hover:border-stone-400 hover:bg-stone-50/60'
                } ${isUploading ? 'pointer-events-none opacity-60' : ''}`}
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-ink">
                  <CloudUpload className="h-6 w-6" strokeWidth={1.6} />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">
                  {queue.length === 0
                    ? 'Toca para elegir fotos y videos, o arrástralos aquí'
                    : 'Agregar más fotos o videos a esta tanda'}
                </p>
                <p className="mt-1 text-xs text-ink-subtle">
                  JPG, PNG, HEIC, WEBP, MP4, MOV • Máximo {APP_CONFIG.maxFilesPerBatch} archivos por
                  tanda
                </p>
              </div>

              {/* Aviso de límite o error general */}
              {(batchWarning || formError) && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{formError || batchWarning}</span>
                </div>
              )}

              {/* Progreso global durante subida */}
              {isUploading && (
                <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-medium text-ink">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Subiendo {Math.min(summary.done + 1, summary.total)} de {summary.total}{' '}
                      archivos...
                    </span>
                    <span>{summary.overallProgress}%</span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-ink transition-all duration-300"
                      style={{ width: `${summary.overallProgress}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-ink-subtle">
                    Mantén esta pantalla abierta hasta que finalice la transferencia.
                  </p>
                </div>
              )}

              {/* Vista previa en grid de archivos seleccionados */}
              {queue.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Seleccionados ({queue.length})
                    </span>
                    <div className="flex items-center gap-2">
                      {!isUploading && (
                        <>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Añadir más
                          </button>
                          <span className="text-stone-300">•</span>
                          <button
                            type="button"
                            onClick={clearAll}
                            className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Limpiar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {queue.map((item) => (
                      <UploadQueueItem
                        key={item.localId}
                        item={item}
                        disabled={isUploading}
                        onRemove={removeItem}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Campos opcionales del invitado */}
              {queue.length > 0 && (
                <div className="grid gap-3.5 rounded-2xl border border-stone-200/80 bg-white p-4 sm:grid-cols-2">
                  <div className={requireEventCode ? '' : 'sm:col-span-2'}>
                    <label
                      htmlFor="guest-name"
                      className="block text-xs font-medium text-ink-muted"
                    >
                      Tu nombre <span className="font-normal text-ink-subtle">(opcional)</span>
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      maxLength={80}
                      disabled={isUploading}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Ej. María y Carlos"
                      className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none disabled:opacity-60"
                    />
                  </div>

                  {requireEventCode && (
                    <div>
                      <label
                        htmlFor="event-code"
                        className="flex items-center gap-1 text-xs font-medium text-ink-muted"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Código del evento
                      </label>
                      <input
                        id="event-code"
                        type="text"
                        required
                        disabled={isUploading}
                        value={eventCode}
                        onChange={(e) => setEventCode(e.target.value)}
                        placeholder="Código de invitación"
                        className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="guest-description"
                      className="block text-xs font-medium text-ink-muted"
                    >
                      Mensaje o descripción{' '}
                      <span className="font-normal text-ink-subtle">(opcional)</span>
                    </label>
                    <textarea
                      id="guest-description"
                      rows={2}
                      maxLength={400}
                      disabled={isUploading}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Cuéntanos sobre este momento o deja un mensaje..."
                      className="mt-1.5 w-full resize-none rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Pie fijo con botón de acción */}
        {!(summary.allFinishedSuccessfully && !isUploading) && queue.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-stone-200/80 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="text-xs text-ink-muted">
              {summary.errors > 0 && !isUploading ? (
                <span className="text-red-700">
                  {summary.errors}{' '}
                  {summary.errors === 1 ? 'archivo con error' : 'archivos con error'}
                </span>
              ) : (
                <span>Sin compresión • Guardado directo en el álbum</span>
              )}
            </div>

            <button
              type="submit"
              form="guest-upload-form"
              disabled={isUploading || summary.uploadable === 0}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas shadow-sm transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Subiendo ({summary.overallProgress}%)
                </>
              ) : summary.errors > 0 && summary.uploadable > 0 ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Reintentar subida ({summary.uploadable})
                </>
              ) : (
                <>
                  <CloudUpload className="h-4 w-4" />
                  Subir {summary.uploadable}{' '}
                  {summary.uploadable === 1 ? 'archivo' : 'archivos'}
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

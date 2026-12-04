import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Film,
  KeyRound,
  Plus,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { useUploader } from '../../hooks/useUploader';
import type { EventConfig, EventLimits } from '../../types/eventConfig';
import {
  detectDeviceName,
  extractDeviceModelFromFiles,
  getDefaultDeviceNameSync,
  isGenericDeviceName,
} from '../../utils/deviceName';
import { ACCEPTED_MEDIA_TYPES } from '../../utils/validation';
import { UploadProgressPanel } from './UploadProgressPanel';
import { UploadSuccess } from './UploadSuccess';

interface UploadDrawerProps {
  open: boolean;
  onClose: () => void;
  uploader: ReturnType<typeof useUploader>;
  eventConfig: EventConfig;
  limits: EventLimits;
}

const STORAGE_GUEST_NAME_KEY = 'event_gallery_guest_name';
const SESSION_EVENT_CODE_KEY = 'event_gallery_event_code';

export function UploadDrawer({
  open,
  onClose,
  uploader,
  eventConfig,
  limits,
}: UploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const eventCodeInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);

  const [hasCustomGuestName, setHasCustomGuestName] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_GUEST_NAME_KEY)?.trim());
    } catch {
      return false;
    }
  });

  const [guestName, setGuestName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_GUEST_NAME_KEY)?.trim();
      if (saved) return saved;
    } catch {
      // Ignorar si localStorage no está disponible
    }
    return getDefaultDeviceNameSync();
  });

  const [description, setDescription] = useState('');
  const [eventCode, setEventCode] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_EVENT_CODE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [formError, setFormError] = useState<string | null>(null);

  const {
    tasks,
    isUploading,
    completedSessionCount,
    summary,
    addFiles,
    pauseTask,
    resumeTask,
    removeTask,
    startOrResumeAll,
    retryFailedTasks,
    clearAll,
  } = uploader;

  // Refinar el modelo real del teléfono con User-Agent Client Hints si el usuario no escribió un nombre propio
  useEffect(() => {
    if (hasCustomGuestName) return;
    let active = true;
    void detectDeviceName().then((detected) => {
      if (active && detected) {
        setGuestName((current) => {
          // Solo actualizar si el usuario todavía no modificó manualmente el campo
          const syncFallback = getDefaultDeviceNameSync();
          if (!current || current === syncFallback) {
            return detected;
          }
          return current;
        });
      }
    });
    return () => {
      active = false;
    };
  }, [hasCustomGuestName]);

  // Permitir cerrar con Escape en cualquier momento (la subida sigue activa en App)
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, open]);

  // Bloquear scroll de fondo cuando el modal está abierto
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleGuestNameChange = (value: string) => {
    setGuestName(value);
    setHasCustomGuestName(true);
  };

  const handleClearGuestName = () => {
    setGuestName('');
    setHasCustomGuestName(true);
  };

  const handleEventCodeChange = (value: string) => {
    setEventCode(value);
    if (formError && value.trim()) {
      setFormError(null);
    }
    try {
      if (value.trim()) {
        sessionStorage.setItem(SESSION_EVENT_CODE_KEY, value.trim());
      } else {
        sessionStorage.removeItem(SESSION_EVENT_CODE_KEY);
      }
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  };

  const buildCurrentMetadata = useCallback(() => {
    const trimmedName = guestName.trim();
    try {
      if (hasCustomGuestName && trimmedName) {
        localStorage.setItem(STORAGE_GUEST_NAME_KEY, trimmedName);
      }
    } catch {
      // Ignorar si localStorage está restringido
    }
    return {
      guestName: trimmedName,
      description: description.trim(),
      eventCode: eventCode.trim(),
    };
  }, [description, eventCode, guestName, hasCustomGuestName]);

  const validateEventCodeIfNeeded = useCallback((): boolean => {
    setFormError(null);
    if (eventConfig.requireEventCode && !eventCode.trim()) {
      setFormError('Ingresa el código del evento arriba para poder iniciar la subida.');
      eventCodeInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      eventCodeInputRef.current?.focus();
      return false;
    }
    return true;
  }, [eventCode, eventConfig.requireEventCode]);

  const refineDeviceNameFromFiles = useCallback(
    (incoming: FileList | File[]) => {
      if (hasCustomGuestName) return;
      void extractDeviceModelFromFiles(incoming).then((exifModel) => {
        if (!exifModel) return;
        setGuestName((current) => (isGenericDeviceName(current) ? exifModel : current));
      });
    },
    [hasCustomGuestName]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = Array.from(e.target.files);
      addFiles(selected);
      refineDeviceNameFromFiles(selected);
      e.target.value = '';
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const dropped = Array.from(e.dataTransfer.files);
        addFiles(dropped);
        refineDeviceNameFromFiles(dropped);
      }
    },
    [addFiles, refineDeviceNameFromFiles]
  );

  const handleContinueUpload = () => {
    if (!validateEventCodeIfNeeded()) return;
    startOrResumeAll(buildCurrentMetadata());
  };

  const handleRetryFailed = () => {
    if (!validateEventCodeIfNeeded()) return;
    retryFailedTasks(buildCurrentMetadata());
  };

  const handleResumeSingle = (localId: string) => {
    if (!validateEventCodeIfNeeded()) return;
    resumeTask(localId, buildCurrentMetadata());
  };

  const handleUploadMore = () => {
    clearAll();
    setDescription('');
    setFormError(null);
  };

  const handleClose = () => {
    if (summary.allFinishedSuccessfully && !isUploading) {
      clearAll();
      setDescription('');
    }
    onClose();
  };

  if (!open) return null;

  const hasEventCode = eventCode.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-canvas text-ink shadow-2xl sm:rounded-3xl">
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-white px-5 py-4 sm:px-6">
          <div>
            <h2
              id="upload-modal-title"
              className="font-event-display text-2xl font-medium tracking-tight text-ink"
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
            aria-label="Cerrar ventana de subida"
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-stone-100 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido con scroll */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {summary.allFinishedSuccessfully && !isUploading ? (
            <UploadSuccess
              uploadedCount={completedSessionCount || summary.success}
              successMessage={eventConfig.successMessage}
              isPublicGalleryEnabled={eventConfig.publicGallery}
              onUploadMore={handleUploadMore}
              onViewGallery={handleClose}
            />
          ) : (
            <div className="space-y-4">
              {/* BLOQUE DESTACADO DE CÓDIGO DEL EVENTO (siempre visible arriba cuando es requerido) */}
              {eventConfig.requireEventCode && (
                <div
                  className={`rounded-2xl border-2 p-4 shadow-sm transition sm:p-5 ${
                    formError && !hasEventCode
                      ? 'border-red-400 bg-red-50/70'
                      : hasEventCode
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : 'border-amber-400 bg-amber-50/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          hasEventCode
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {hasEventCode ? (
                          <CheckCircle2 className="h-5 w-5" />
                        ) : (
                          <KeyRound className="h-5 w-5" />
                        )}
                      </span>
                      <div>
                        <label
                          htmlFor="event-code"
                          className="block text-sm font-bold text-ink sm:text-base"
                        >
                          Código del evento
                        </label>
                        <p className="text-xs text-ink-muted">
                          Ingresa el código compartido por el organizador para subir archivos.
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        hasEventCode
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200/80 text-amber-950'
                      }`}
                    >
                      {hasEventCode ? 'Ingresado' : 'Obligatorio'}
                    </span>
                  </div>

                  <input
                    ref={eventCodeInputRef}
                    id="event-code"
                    type="text"
                    required
                    autoComplete="off"
                    autoCapitalize="characters"
                    value={eventCode}
                    onChange={(e) => handleEventCodeChange(e.target.value)}
                    placeholder="Escribe aquí el código del evento"
                    className="mt-3.5 w-full rounded-xl border-2 border-stone-300 bg-white px-4 py-3.5 text-base font-semibold tracking-wider text-ink placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-subtle focus:border-ink focus:outline-none sm:text-lg"
                  />

                  {formError && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {formError}
                    </p>
                  )}
                </div>
              )}

              {/* Input oculto multi-archivo sin límite de cantidad */}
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
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-7 ${
                  isDragging
                    ? 'border-ink bg-stone-100'
                    : 'border-stone-300 bg-white hover:border-stone-400 hover:bg-stone-50/60'
                }`}
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-ink">
                  <CloudUpload className="h-6 w-6" strokeWidth={1.6} />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">
                  {tasks.length === 0
                    ? 'Toca para elegir fotos y videos, o arrástralos aquí'
                    : 'Agregar más fotos o videos a la cola'}
                </p>
                <p className="mt-1 text-xs text-ink-subtle">
                  JPG, PNG, HEIC, WEBP, MP4, MOV • Sin límite de archivos (sube hasta 3 a la vez)
                </p>
              </div>

              {/* Aviso claro sobre videos 1080p vs 4K y límite de 300MB */}
              <div className="flex items-start gap-2.5 rounded-2xl border border-stone-200/90 bg-white px-4 py-3 text-xs text-ink-muted">
                <Film className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                <span>
                  Se recomienda grabar en 1080p; los videos en 4K pueden superar el límite de{' '}
                  {limits.maxVideoMb}MB.
                </span>
              </div>

              {/* Error general cuando no es de código del evento */}
              {formError && !eventConfig.requireEventCode && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Datos opcionales del invitado (con nombre del teléfono por defecto editable) */}
              {tasks.length > 0 && (
                <div className="space-y-3.5 rounded-2xl border border-stone-200/80 bg-white p-4">
                  <div>
                    <label
                      htmlFor="guest-name"
                      className="flex items-center justify-between text-xs font-medium text-ink-muted"
                    >
                      <span>
                        Tu nombre <span className="font-normal text-ink-subtle">(opcional)</span>
                      </span>
                      {!hasCustomGuestName && guestName && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal text-ink-subtle">
                          <Smartphone className="h-3 w-3" />
                          Detectado del dispositivo
                        </span>
                      )}
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="guest-name"
                        type="text"
                        maxLength={80}
                        value={guestName}
                        onChange={(e) => handleGuestNameChange(e.target.value)}
                        placeholder={eventConfig.guestNamePlaceholder}
                        className="w-full rounded-xl border border-stone-200 bg-canvas py-2.5 pl-3.5 pr-9 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
                      />
                      {guestName && (
                        <button
                          type="button"
                          onClick={handleClearGuestName}
                          title="Borrar y escribir tu nombre"
                          aria-label="Borrar nombre"
                          className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle transition hover:bg-stone-200/80 hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {!hasCustomGuestName && (
                      <p className="mt-1 text-[11px] text-ink-subtle">
                        Usamos tu dispositivo por defecto; puedes cambiarlo por tu nombre cuando
                        quieras.
                      </p>
                    )}
                  </div>

                  <div>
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
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Cuéntanos sobre este momento o deja un mensaje..."
                      className="mt-1.5 w-full resize-none rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Panel simplificado de progreso con reanudación por archivo */}
              {tasks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Añadir más archivos
                    </button>

                    {!isUploading && (
                      <button
                        type="button"
                        onClick={clearAll}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Limpiar cola
                      </button>
                    )}
                  </div>

                  <UploadProgressPanel
                    tasks={tasks}
                    summary={summary}
                    onContinueUpload={handleContinueUpload}
                    onRetryAllFailed={handleRetryFailed}
                    onPauseTask={pauseTask}
                    onResumeTask={handleResumeSingle}
                    onRemoveTask={removeTask}
                    onSelectFilesToReattach={() => fileInputRef.current?.click()}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

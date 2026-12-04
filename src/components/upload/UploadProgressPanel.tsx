import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { UploadTask } from '../../types/media';
import { formatBytes } from '../../utils/format';

interface UploadProgressSummary {
  total: number;
  uploading: number;
  pending: number;
  paused: number;
  failed: number;
  retryableFailed: number;
  validationErrors: number;
  success: number;
  needsReattach: number;
  pendingToUpload: number;
  remainingCount: number;
  overallProgress: number;
  isUploading: boolean;
  hasPausedOrInterrupted: boolean;
}

interface UploadProgressPanelProps {
  tasks: UploadTask[];
  summary: UploadProgressSummary;
  onContinueUpload: () => void;
  onRetryAllFailed: () => void;
  onPauseTask: (localId: string) => void;
  onResumeTask: (localId: string) => void;
  onRemoveTask: (localId: string) => void;
  onSelectFilesToReattach: () => void;
}

export function UploadProgressPanel({
  tasks,
  summary,
  onContinueUpload,
  onRetryAllFailed,
  onPauseTask,
  onResumeTask,
  onRemoveTask,
  onSelectFilesToReattach,
}: UploadProgressPanelProps) {
  const [showDetails, setShowDetails] = useState(false);

  const pendingLabelCount = summary.pending + summary.paused + summary.uploading;
  const hasIdleResumableWork =
    !summary.isUploading &&
    (summary.paused > 0 || summary.pending > 0 || summary.retryableFailed > 0);

  // Botón principal: "Continuar subiendo" (deshabilitado mientras sube; si no hay tareas activas, "Reanudar subida" cuando hay tareas pausadas/interrumpidas o pendientes por reanudar)
  const primaryButtonLabel = summary.isUploading
    ? 'Continuar subiendo'
    : summary.hasPausedOrInterrupted || summary.needsReattach > 0
    ? 'Reanudar subida'
    : 'Continuar subiendo';

  const primaryDisabled =
    summary.isUploading ||
    (summary.pendingToUpload === 0 && summary.retryableFailed === 0 && summary.needsReattach === 0);

  const handlePrimaryClick = () => {
    if (summary.pendingToUpload > 0) {
      onContinueUpload();
    } else if (summary.retryableFailed > 0) {
      onRetryAllFailed();
    } else if (summary.needsReattach > 0) {
      onSelectFilesToReattach();
    }
  };

  const validationFailedTasks = tasks.filter((t) => t.isValidationError);

  return (
    <div className="space-y-3 rounded-2xl border border-stone-200/90 bg-white p-4 shadow-sm sm:p-5">
      {/* Encabezado de estado conciso */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">
            {summary.isUploading
              ? `Subiendo ${summary.uploading} de ${pendingLabelCount} ${
                  pendingLabelCount === 1 ? 'archivo pendiente' : 'archivos pendientes'
                }`
              : pendingLabelCount > 0
              ? `${pendingLabelCount} ${
                  pendingLabelCount === 1 ? 'archivo pendiente' : 'archivos pendientes'
                }`
              : summary.failed > 0
              ? `${summary.failed} ${
                  summary.failed === 1 ? 'archivo requiere atención' : 'archivos requieren atención'
                }`
              : 'Transferencia completada'}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <span className="text-emerald-700 font-medium">
              {summary.success} {summary.success === 1 ? 'completado' : 'completados'}
            </span>
            {summary.failed > 0 && (
              <span className="text-red-700 font-medium">
                {summary.failed} {summary.failed === 1 ? 'fallido' : 'fallidos'}
              </span>
            )}
            <span>Total en cola: {summary.total}</span>
          </div>
        </div>

        <span className="text-lg font-semibold tabular-nums text-ink">
          {summary.overallProgress}%
        </span>
      </div>

      {/* Barra de progreso global */}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${summary.overallProgress}%`,
            backgroundColor: 'var(--color-primary, #1C1917)',
          }}
        />
      </div>

      {/* Aviso si existen sesiones recuperadas de localStorage tras recargar la página */}
      {summary.needsReattach > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Se recuperaron <strong>{summary.needsReattach}</strong>{' '}
            {summary.needsReattach === 1 ? 'sesión guardada' : 'sesiones guardadas'} de Google Drive.
            Vuelve a seleccionar {summary.needsReattach === 1 ? 'ese archivo' : 'esos archivos'} para
            continuar desde el punto exacto donde quedó.
          </span>
          <button
            type="button"
            onClick={onSelectFilesToReattach}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-amber-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-amber-950"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Seleccionar archivos
          </button>
        </div>
      )}

      {/* Errores de validación específicos por archivo (ej. video > 300 MB) sin bloquear los demás */}
      {validationFailedTasks.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/70 p-3">
          {validationFailedTasks.map((task) => (
            <div
              key={task.localId}
              className="flex items-start justify-between gap-2 text-xs text-red-800"
            >
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="leading-snug">{task.error}</span>
              </div>
              <button
                type="button"
                onClick={() => onRemoveTask(task.localId)}
                className="shrink-0 rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-100"
              >
                Eliminar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Acciones principales */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handlePrimaryClick}
          disabled={primaryDisabled}
          className="btn-event-primary inline-flex flex-1 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium shadow-sm transition disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none"
        >
          {summary.isUploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {primaryButtonLabel}
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              {hasIdleResumableWork || summary.needsReattach > 0
                ? primaryButtonLabel
                : 'Continuar subiendo'}
            </>
          )}
        </button>

        {summary.retryableFailed > 0 && (
          <button
            type="button"
            onClick={onRetryAllFailed}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 transition hover:bg-red-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reintentar fallidos ({summary.retryableFailed})
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowDetails((prev) => !prev)}
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-ink-muted underline-offset-4 transition hover:text-ink hover:underline"
        >
          {showDetails ? (
            <>
              Ocultar detalles
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Ver detalles
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Nota discreta sobre reanudación tras cambio de app en móvil */}
      <p className="text-[11px] leading-relaxed text-ink-subtle">
        Puedes cambiar de aplicación; si la subida se interrumpe, al regresar solo pulsa
        &lsquo;Continuar subiendo&rsquo; y el progreso no se perderá.
      </p>

      {/* Lista expandible opcional de detalles por archivo */}
      {showDetails && (
        <div className="max-h-72 space-y-2 overflow-y-auto border-t border-stone-100 pt-3">
          {tasks.map((task) => (
            <div
              key={task.localId}
              className={`rounded-xl border p-2.5 transition ${
                task.status === 'failed'
                  ? 'border-red-200 bg-red-50/40'
                  : task.status === 'success'
                  ? 'border-emerald-200/80 bg-emerald-50/30'
                  : 'border-stone-200/80 bg-canvas'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-ink-muted border border-stone-200/70">
                  {task.mediaType === 'video' ? (
                    <Film className="h-4 w-4" />
                  ) : (
                    <ImageIcon className="h-4 w-4" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-medium text-ink" title={task.fileName}>
                      {task.fileName}
                    </p>
                    <StatusBadge task={task} />
                  </div>

                  <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-subtle">
                    <span>{formatBytes(task.size)}</span>
                    {task.status === 'uploading' || task.status === 'paused' ? (
                      <>
                        <span>•</span>
                        <span>{task.progress}%</span>
                      </>
                    ) : null}
                    {task.sessionUri && task.status !== 'success' && (
                      <>
                        <span>•</span>
                        <span className="text-emerald-700">Reanudable</span>
                      </>
                    )}
                  </div>

                  {/* Barra de progreso individual */}
                  {!task.isValidationError && (
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-stone-200/70">
                      <div
                        className={`h-full transition-all duration-200 ${
                          task.status === 'failed'
                            ? 'bg-red-500'
                            : task.status === 'success'
                            ? 'bg-emerald-500'
                            : task.status === 'paused'
                            ? 'bg-amber-500'
                            : 'bg-ink'
                        }`}
                        style={{ width: `${task.status === 'success' ? 100 : task.progress}%` }}
                      />
                    </div>
                  )}

                  {task.error && (
                    <p className="mt-1 text-[11px] leading-tight text-red-700">{task.error}</p>
                  )}
                </div>

                {/* Controles independientes por archivo */}
                <div className="flex shrink-0 items-center gap-1">
                  {task.status === 'uploading' && (
                    <button
                      type="button"
                      onClick={() => onPauseTask(task.localId)}
                      title="Pausar este archivo"
                      aria-label={`Pausar ${task.fileName}`}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-ink-muted hover:text-ink"
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {(task.status === 'paused' || task.status === 'failed') &&
                    !task.isValidationError &&
                    task.file && (
                      <button
                        type="button"
                        onClick={() => onResumeTask(task.localId)}
                        title="Reanudar solo este archivo"
                        aria-label={`Reanudar ${task.fileName}`}
                        className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Reanudar
                      </button>
                    )}

                  {task.needsFileReattach && (
                    <button
                      type="button"
                      onClick={onSelectFilesToReattach}
                      className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                    >
                      Reconectar
                    </button>
                  )}

                  {task.status !== 'success' && (
                    <button
                      type="button"
                      onClick={() => onRemoveTask(task.localId)}
                      title="Quitar de la cola"
                      aria-label={`Eliminar ${task.fileName}`}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ task }: { task: UploadTask }) {
  switch (task.status) {
    case 'uploading':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-medium text-ink">
          <Loader2 className="h-2.5 w-2.5 animate-spin" />
          Subiendo
        </span>
      );
    case 'paused':
      return (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
          {task.needsFileReattach ? 'Pendiente de reconectar' : 'Pausado'}
        </span>
      );
    case 'failed':
      return (
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-800">
          Error
        </span>
      );
    case 'success':
      return (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
          <CheckCircle2 className="h-2.5 w-2.5" />
          Listo
        </span>
      );
    default:
      return (
        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-ink-muted">
          En cola
        </span>
      );
  }
}

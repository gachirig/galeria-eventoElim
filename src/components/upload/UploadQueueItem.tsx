import { useState } from 'react';
import { AlertCircle, CheckCircle2, Film, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { UploadQueueItem as QueueItemType } from '../../types/media';
import { formatBytes } from '../../utils/format';

interface UploadQueueItemProps {
  item: QueueItemType;
  disabled: boolean;
  onRemove: (localId: string) => void;
}

export function UploadQueueItem({ item, disabled, onRemove }: UploadQueueItemProps) {
  const [previewFailed, setPreviewFailed] = useState(false);

  const isWorking = item.status === 'uploading' || item.status === 'processing';

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white transition ${
        item.status === 'error'
          ? 'border-red-200 bg-red-50/30'
          : item.status === 'done'
          ? 'border-emerald-200'
          : 'border-stone-200/90'
      }`}
    >
      {/* Vista previa visual */}
      <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
        {item.mediaType === 'video' ? (
          <video
            src={item.previewUrl}
            muted
            playsInline
            preload="metadata"
            className="h-full w-full object-cover"
          />
        ) : !previewFailed ? (
          <img
            src={item.previewUrl}
            alt={item.fileName}
            onError={() => setPreviewFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center text-ink-muted">
            <ImageIcon className="h-7 w-7 opacity-60" strokeWidth={1.5} />
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {item.fileName.split('.').pop() || 'Imagen'}
            </span>
          </div>
        )}

        {/* Insignia de video */}
        {item.mediaType === 'video' && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            <Film className="h-3 w-3" />
            Video
          </span>
        )}

        {/* Botón eliminar individual */}
        {!disabled && item.status !== 'done' && (
          <button
            type="button"
            onClick={() => onRemove(item.localId)}
            aria-label={`Quitar ${item.fileName}`}
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Overlay de progreso o estado */}
        {isWorking && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 p-3 text-white backdrop-blur-[1px]">
            <Loader2 className="mb-1.5 h-5 w-5 animate-spin" />
            <span className="text-xs font-semibold">{item.progress}%</span>
            <span className="mt-0.5 text-[10px] text-white/80">
              {item.status === 'processing' ? 'Guardando...' : 'Subiendo...'}
            </span>
          </div>
        )}

        {item.status === 'done' && (
          <div className="absolute inset-0 flex items-center justify-center bg-emerald-950/25">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
              <CheckCircle2 className="h-5 w-5" />
            </span>
          </div>
        )}
      </div>

      {/* Barra de progreso fina por archivo */}
      <div className="h-1 w-full bg-stone-100">
        <div
          className={`h-full transition-all duration-200 ${
            item.status === 'error'
              ? 'bg-red-500'
              : item.status === 'done'
              ? 'bg-emerald-500'
              : 'bg-ink'
          }`}
          style={{
            width: `${item.status === 'error' ? 100 : item.progress}%`,
          }}
        />
      </div>

      {/* Metadatos del archivo */}
      <div className="p-2.5">
        <p className="truncate text-xs font-medium text-ink" title={item.fileName}>
          {item.fileName}
        </p>
        <p className="mt-0.5 text-[11px] text-ink-subtle">{formatBytes(item.size)}</p>

        {item.status === 'error' && item.errorMessage && (
          <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-tight text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{item.errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}

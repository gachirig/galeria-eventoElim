import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { UploadTask } from '../../types/media';
import { formatBytes } from '../../utils/format';

interface UploadQueueItemProps {
  item: UploadTask;
  disabled?: boolean;
  onRemove: (localId: string) => void;
  onPause?: (localId: string) => void;
  onResume?: (localId: string) => void;
}

export function UploadQueueItem({
  item,
  disabled = false,
  onRemove,
  onPause,
  onResume,
}: UploadQueueItemProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    if (!item.file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(item.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file]);

  const isWorking = item.status === 'uploading';

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white transition ${
        item.status === 'failed'
          ? 'border-red-200 bg-red-50/30'
          : item.status === 'success'
          ? 'border-emerald-200'
          : 'border-stone-200/90'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
        {previewUrl && item.mediaType === 'video' ? (
          <video
            src={previewUrl}
            muted
            playsInline
            preload="metadata"
            className="h-full w-full object-contain bg-stone-100"
          />
        ) : previewUrl && !previewFailed ? (
          <img
            src={previewUrl}
            alt={item.fileName}
            onError={() => setPreviewFailed(true)}
            className="h-full w-full object-contain bg-stone-100"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center text-ink-muted">
            {item.mediaType === 'video' ? (
              <Film className="h-7 w-7 opacity-60" strokeWidth={1.5} />
            ) : (
              <ImageIcon className="h-7 w-7 opacity-60" strokeWidth={1.5} />
            )}
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {item.fileName.split('.').pop() || 'Archivo'}
            </span>
          </div>
        )}

        {item.mediaType === 'video' && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            <Film className="h-3 w-3" />
            Video
          </span>
        )}

        {!disabled && item.status !== 'success' && (
          <button
            type="button"
            onClick={() => onRemove(item.localId)}
            aria-label={`Quitar ${item.fileName}`}
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {isWorking && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 p-3 text-white backdrop-blur-[1px]">
            <Loader2 className="mb-1.5 h-5 w-5 animate-spin" />
            <span className="text-xs font-semibold">{item.progress}%</span>
            {onPause && (
              <button
                type="button"
                onClick={() => onPause(item.localId)}
                className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/30"
              >
                <Pause className="h-2.5 w-2.5" />
                Pausar
              </button>
            )}
          </div>
        )}

        {item.status === 'success' && (
          <div className="absolute inset-0 flex items-center justify-center bg-emerald-950/25">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
              <CheckCircle2 className="h-5 w-5" />
            </span>
          </div>
        )}
      </div>

      <div className="h-1 w-full bg-stone-100">
        <div
          className={`h-full transition-all duration-200 ${
            item.status === 'failed'
              ? 'bg-red-500'
              : item.status === 'success'
              ? 'bg-emerald-500'
              : item.status === 'paused'
              ? 'bg-amber-500'
              : 'bg-ink'
          }`}
          style={{
            width: `${item.status === 'failed' ? 100 : item.progress}%`,
          }}
        />
      </div>

      <div className="p-2.5">
        <p className="truncate text-xs font-medium text-ink" title={item.fileName}>
          {item.fileName}
        </p>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="text-[11px] text-ink-subtle">{formatBytes(item.size)}</p>
          {(item.status === 'paused' || item.status === 'failed') &&
            !item.isValidationError &&
            item.file &&
            onResume && (
              <button
                type="button"
                onClick={() => onResume(item.localId)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-ink hover:underline"
              >
                <Play className="h-2.5 w-2.5 fill-current" />
                Reanudar
              </button>
            )}
        </div>

        {item.status === 'failed' && item.error && (
          <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-tight text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{item.error}</span>
          </div>
        )}
      </div>
    </div>
  );
}

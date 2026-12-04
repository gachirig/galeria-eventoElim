import { CheckCircle2, Images, Plus } from 'lucide-react';

interface UploadSuccessProps {
  uploadedCount: number;
  successMessage?: string;
  isPublicGalleryEnabled: boolean;
  onUploadMore: () => void;
  onViewGallery: () => void;
}

export function UploadSuccess({
  uploadedCount,
  successMessage = 'Tus fotos ya están en el álbum',
  isPublicGalleryEnabled,
  onUploadMore,
  onViewGallery,
}: UploadSuccessProps) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center animate-fade-in">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-8 ring-emerald-50/50">
        <CheckCircle2 className="h-8 w-8" strokeWidth={1.75} />
      </div>

      <h3 className="mt-6 font-event-display text-3xl font-medium text-ink">
        {successMessage}
      </h3>

      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">
        {uploadedCount === 1
          ? 'Se guardó 1 archivo en su calidad original. ¡Gracias por compartir este recuerdo!'
          : `Se guardaron ${uploadedCount} archivos en su calidad original. ¡Gracias por compartir estos recuerdos!`}
      </p>

      <div className="mt-8 flex w-full max-w-xs flex-col gap-2.5 sm:max-w-md sm:flex-row sm:justify-center">
        {isPublicGalleryEnabled && (
          <button
            type="button"
            onClick={onViewGallery}
            className="btn-event-primary inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-medium transition"
          >
            <Images className="h-4 w-4" />
            Ver la galería
          </button>
        )}
        <button
          type="button"
          onClick={onUploadMore}
          className="inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-medium text-ink transition hover:border-stone-400 hover:bg-stone-50"
        >
          <Plus className="h-4 w-4" />
          Subir más recuerdos
        </button>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, X } from 'lucide-react';
import { APP_CONFIG } from '../../config/env';

interface QrCodeModalProps {
  open: boolean;
  onClose: () => void;
  eventTitle?: string;
}

export function QrCodeModal({ open, onClose, eventTitle }: QrCodeModalProps) {
  const displayTitle = eventTitle?.trim() || APP_CONFIG.eventTitle;
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    if (!open || !shareUrl) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 640,
      margin: 2,
      color: {
        dark: '#1C1917',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silencioso si el navegador restringe portapapeles
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-stone-100 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="qr-modal-title" className="font-serif text-2xl font-medium text-ink">
          Código QR del evento
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Imprímelo o compártelo para que los invitados suban fotos sin instalar nada.
        </p>

        <div className="mx-auto mt-5 flex aspect-square w-56 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white p-3">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`Código QR para ${displayTitle}`} className="h-full w-full" />
          ) : (
            <div className="skeleton-shimmer h-full w-full rounded-xl" />
          )}
        </div>

        <div className="mt-4 rounded-xl border border-stone-200 bg-canvas px-3 py-2 text-xs text-ink-muted">
          <p className="truncate font-mono">{shareUrl}</p>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2.5 text-xs font-medium text-ink transition hover:bg-stone-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar enlace'}
          </button>

          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`QR-${displayTitle.replace(/\s+/g, '-')}.png`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-xs font-medium text-canvas transition hover:bg-stone-800"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar PNG
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

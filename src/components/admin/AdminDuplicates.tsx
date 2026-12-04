import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  Film,
  Loader2,
  ScanSearch,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { fetchAdminThumbnailsBatch } from '../../services/api';
import type { MediaItem } from '../../types/media';
import {
  computeVisualSignature,
  findDuplicateGroups,
  getSensitivityPresets,
  type DuplicateGroup,
  type DuplicateSensitivity,
  type VisualSignature,
} from '../../utils/duplicates';
import { formatBytes, formatShortDate } from '../../utils/format';

interface AdminDuplicatesProps {
  adminCode: string;
  items: MediaItem[];
  deleting: boolean;
  onDeleteFiles: (driveFileIds: string[]) => Promise<void>;
}

const THUMB_BATCH_SIZE = 15;

export function AdminDuplicates({
  adminCode,
  items,
  deleting,
  onDeleteFiles,
}: AdminDuplicatesProps) {
  const [sensitivity, setSensitivity] = useState<DuplicateSensitivity>('balanced');
  const [signatures, setSignatures] = useState<Record<string, VisualSignature>>({});
  const [scanning, setScanning] = useState(false);
  const [scanDone, setScanDone] = useState(false);
  const [scanProgress, setScanProgress] = useState({ current: 0, total: 0 });
  const [scanError, setScanError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);

  // Mapa groupId -> Set de driveFileId que el administrador decide CONSERVAR
  const [keptByGroup, setKeptByGroup] = useState<Record<string, Set<string>>>({});
  const cancelScanRef = useRef(false);

  const photoItems = useMemo(() => items.filter((i) => i.mediaType === 'image'), [items]);
  const sensitivityPresets = useMemo(() => getSensitivityPresets(), []);

  const groups = useMemo(
    () => findDuplicateGroups(items, signatures, sensitivity),
    [items, sensitivity, signatures]
  );

  // Inicializar selección recomendada por defecto (conservar solo la mejor foto de cada grupo)
  useEffect(() => {
    setKeptByGroup((prev) => {
      const next: Record<string, Set<string>> = {};
      for (const group of groups) {
        const existing = prev[group.groupId];
        if (existing) {
          // Conservar solo IDs que aún existan en el grupo
          const validIds = new Set(group.items.map((i) => i.driveFileId));
          const filtered = new Set(Array.from(existing).filter((id) => validIds.has(id)));
          next[group.groupId] =
            filtered.size > 0 ? filtered : new Set([group.recommendedId]);
        } else {
          next[group.groupId] = new Set([group.recommendedId]);
        }
      }
      return next;
    });
  }, [groups]);

  useEffect(() => {
    return () => {
      cancelScanRef.current = true;
    };
  }, []);

  const handleRunVisualScan = async () => {
    if (scanning) return;
    const pendingPhotos = photoItems.filter((item) => !signatures[item.driveFileId]);

    if (pendingPhotos.length === 0) {
      setScanDone(true);
      return;
    }

    cancelScanRef.current = false;
    setScanning(true);
    setScanError(null);
    setScanProgress({ current: 0, total: pendingPhotos.length });

    let processed = 0;
    let useDirectBrowserFallback = false;
    let totalComputedInRun = 0;

    try {
      for (let i = 0; i < pendingPhotos.length; i += THUMB_BATCH_SIZE) {
        if (cancelScanRef.current) break;

        const batch = pendingPhotos.slice(i, i + THUMB_BATCH_SIZE);
        const batchIds = batch.map((b) => b.driveFileId);
        let thumbMap: Record<string, string> = {};

        if (!useDirectBrowserFallback) {
          try {
            thumbMap = await fetchAdminThumbnailsBatch(adminCode, batchIds);
          } catch (batchErr) {
            const msg = batchErr instanceof Error ? batchErr.message : '';
            if (msg.includes('adminFetchThumbnails') || msg.includes('no soportada')) {
              // El despliegue de Apps Script aún está en una versión anterior: probar vía CDN directo
              useDirectBrowserFallback = true;
            } else {
              throw batchErr;
            }
          }
        }

        if (cancelScanRef.current) break;

        const computedEntries: Record<string, VisualSignature> = {};
        await Promise.all(
          batch.map(async (item) => {
            const candidateSrc = useDirectBrowserFallback
              ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(item.driveFileId)}=w64`
              : thumbMap[item.driveFileId];
            if (!candidateSrc) return;
            const sig = await computeVisualSignature(candidateSrc);
            if (sig) {
              computedEntries[item.driveFileId] = sig;
              totalComputedInRun++;
            }
          })
        );

        if (Object.keys(computedEntries).length > 0) {
          setSignatures((prev) => ({ ...prev, ...computedEntries }));
        }

        processed += batch.length;
        setScanProgress({ current: processed, total: pendingPhotos.length });
      }

      if (!cancelScanRef.current) {
        if (useDirectBrowserFallback && totalComputedInRun === 0) {
          setScanError(
            'Tu Google Apps Script todavía está ejecutando una versión anterior (sin adminFetchThumbnails). Pega el nuevo Code.gs y publica una "Nueva versión" en Implementar → Administrar implementaciones → Editar (lápiz).'
          );
        } else {
          setScanDone(true);
        }
      }
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el escaneo visual. Verifica que publicaste la nueva versión de Code.gs en Apps Script.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleCancelScan = () => {
    cancelScanRef.current = true;
    setScanning(false);
  };

  const toggleKeepItem = (group: DuplicateGroup, driveFileId: string) => {
    setKeptByGroup((prev) => {
      const current = new Set(prev[group.groupId] || [group.recommendedId]);
      if (current.has(driveFileId)) {
        // Evitar dejar el grupo con 0 fotos conservadas por accidente
        if (current.size <= 1) return prev;
        current.delete(driveFileId);
      } else {
        current.add(driveFileId);
      }
      return { ...prev, [group.groupId]: current };
    });
  };

  const selectOnlyBestInGroup = (group: DuplicateGroup, targetId: string) => {
    setKeptByGroup((prev) => ({
      ...prev,
      [group.groupId]: new Set([targetId]),
    }));
  };

  const getGroupIdsToDelete = (group: DuplicateGroup): string[] => {
    const kept = keptByGroup[group.groupId] || new Set([group.recommendedId]);
    return group.items
      .map((i) => i.driveFileId)
      .filter((id) => !kept.has(id));
  };

  const allDuplicateIdsToDelete = useMemo(() => {
    const ids: string[] = [];
    for (const group of groups) {
      const kept = keptByGroup[group.groupId] || new Set([group.recommendedId]);
      for (const item of group.items) {
        if (!kept.has(item.driveFileId)) {
          ids.push(item.driveFileId);
        }
      }
    }
    return ids;
  }, [groups, keptByGroup]);

  const totalReclaimableBytes = useMemo(() => {
    const deleteSet = new Set(allDuplicateIdsToDelete);
    return items.reduce((sum, item) => (deleteSet.has(item.driveFileId) ? sum + item.size : sum), 0);
  }, [allDuplicateIdsToDelete, items]);

  const scannedCount = useMemo(
    () => photoItems.filter((p) => Boolean(signatures[p.driveFileId])).length,
    [photoItems, signatures]
  );

  return (
    <div className="space-y-5 text-ink">
      {/* Tarjeta de control del detector */}
      <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-700" />
              <h2 className="font-event-display text-xl font-medium text-ink sm:text-2xl">
                Detector de fotos duplicadas
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              Detecta al instante archivos idénticos y, con el <strong>escaneo visual</strong>,
              encuentra también la misma foto subida en distinta calidad (por ejemplo original vs.
              WhatsApp) o ráfagas casi iguales para conservar solo la mejor.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            {scanning ? (
              <button
                type="button"
                onClick={handleCancelScan}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-4 py-2.5 text-xs font-medium text-ink hover:bg-stone-50 sm:w-auto"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar escaneo
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunVisualScan}
                disabled={photoItems.length < 2 || deleting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas shadow-sm transition hover:bg-stone-800 disabled:opacity-50 sm:w-auto"
              >
                <ScanSearch className="h-4 w-4" />
                {scannedCount >= photoItems.length && photoItems.length > 0
                  ? 'Escaneo visual completado'
                  : 'Escaneo visual inteligente'}
              </button>
            )}

            {photoItems.length > 0 && (
              <span className="text-[11px] text-ink-subtle">
                {scannedCount} de {photoItems.length} fotos analizadas visualmente
              </span>
            )}
          </div>
        </div>

        {/* Barra de progreso durante escaneo visual */}
        {scanning && scanProgress.total > 0 && (
          <div className="mt-4 rounded-xl border border-stone-200 bg-canvas p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-ink">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analizando similitud visual ({scanProgress.current} de {scanProgress.total})...
              </span>
              <span>{Math.round((scanProgress.current / scanProgress.total) * 100)}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full rounded-full bg-ink transition-all duration-300"
                style={{
                  width: `${Math.round((scanProgress.current / scanProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Selector de sensibilidad visual */}
        <div className="mt-4 border-t border-stone-100 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Sensibilidad de comparación visual
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['strict', 'balanced', 'broad'] as const).map((level) => {
              const preset = sensitivityPresets[level];
              const active = sensitivity === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSensitivity(level)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-ink bg-stone-50 ring-1 ring-ink'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <p className="text-xs font-semibold text-ink">{preset.label}</p>
                  <p className="mt-0.5 hidden text-[11px] leading-snug text-ink-subtle sm:block">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {scanError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* Resumen global y botón de borrado masivo */}
      {groups.length > 0 ? (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-950">
                {groups.length}{' '}
                {groups.length === 1
                  ? 'grupo de fotos repetidas encontrado'
                  : 'grupos de fotos repetidas encontrados'}
              </p>
              <p className="text-xs text-amber-900/80">
                {allDuplicateIdsToDelete.length}{' '}
                {allDuplicateIdsToDelete.length === 1 ? 'copia marcada' : 'copias marcadas'} para
                eliminar • Ahorro estimado:{' '}
                <strong>{formatBytes(totalReclaimableBytes)}</strong>
              </p>
            </div>

            <button
              type="button"
              disabled={allDuplicateIdsToDelete.length === 0 || deleting}
              onClick={() => void onDeleteFiles(allDuplicateIdsToDelete)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50 sm:w-auto"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Eliminando de Drive...
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar todos los duplicados ({allDuplicateIdsToDelete.length})
                </>
              )}
            </button>
          </div>

          {/* Lista de grupos duplicados */}
          <div className="space-y-4">
            {groups.map((group, groupIdx) => {
              const keptSet = keptByGroup[group.groupId] || new Set([group.recommendedId]);
              const idsToDelete = getGroupIdsToDelete(group);

              return (
                <div
                  key={group.groupId}
                  className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm"
                >
                  {/* Cabecera del grupo */}
                  <div className="flex flex-col gap-2.5 border-b border-stone-100 bg-stone-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        Grupo #{groupIdx + 1}
                      </span>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-950">
                        {group.reasonLabel}
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        ★ {group.recommendedReason}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={idsToDelete.length === 0 || deleting}
                      onClick={() => void onDeleteFiles(idsToDelete)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-45 sm:w-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar copias de este grupo ({idsToDelete.length})
                    </button>
                  </div>

                  {/* Fotos del grupo lado a lado */}
                  <div className="grid grid-cols-2 gap-3 p-3.5 sm:grid-cols-3 sm:p-4 lg:grid-cols-4">
                    {group.items.map((item) => {
                      const isKept = keptSet.has(item.driveFileId);
                      const isRecommended = item.driveFileId === group.recommendedId;

                      return (
                        <div
                          key={item.driveFileId}
                          className={`flex flex-col overflow-hidden rounded-2xl border-2 transition ${
                            isKept
                              ? 'border-emerald-500 bg-emerald-50/20'
                              : 'border-red-200 bg-red-50/25 opacity-90'
                          }`}
                        >
                          {/* Miniatura con botón de inspección ampliada */}
                          <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
                            {item.mediaType === 'video' &&
                            item.thumbnailUrl.startsWith('blob:') ? (
                              <div className="flex h-full w-full items-center justify-center bg-stone-200 text-ink-muted">
                                <Film className="h-7 w-7" />
                              </div>
                            ) : (
                              <img
                                src={item.thumbnailUrl}
                                alt={item.fileName}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-contain bg-stone-900/5"
                              />
                            )}

                            {/* Insignia de estado */}
                            <span
                              className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-sm ${
                                isKept
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-red-600 text-white'
                              }`}
                            >
                              {isKept ? (
                                <>
                                  {isRecommended ? (
                                    <Star className="h-3 w-3 fill-current" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  {isRecommended ? 'Mejor' : 'Conservar'}
                                </>
                              ) : (
                                'Eliminar'
                              )}
                            </span>

                            {/* Lupa para ver detalle real antes de decidir */}
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              title="Ver foto en grande para comparar calidad"
                              aria-label={`Ver ${item.fileName} en grande`}
                              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Datos técnicos clave para comparar calidad */}
                          <div className="flex flex-1 flex-col justify-between p-2.5 text-[11px]">
                            <div>
                              <p
                                className="truncate font-semibold text-ink"
                                title={item.fileName}
                              >
                                {item.fileName}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-ink-muted">
                                <span className="font-semibold text-ink">
                                  {formatBytes(item.size)}
                                </span>
                                {item.width && item.height ? (
                                  <>
                                    <span>•</span>
                                    <span>
                                      {item.width}×{item.height}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                              <p className="mt-0.5 truncate text-[10px] text-ink-subtle">
                                {item.guestName || 'Sin nombre'} •{' '}
                                {formatShortDate(item.uploadedAt)}
                              </p>
                            </div>

                            {/* Acciones de selección */}
                            <div className="mt-2.5 flex flex-col gap-1.5">
                              <button
                                type="button"
                                onClick={() => selectOnlyBestInGroup(group, item.driveFileId)}
                                className={`w-full rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition ${
                                  isKept && keptSet.size === 1
                                    ? 'bg-emerald-600 text-white'
                                    : 'border border-stone-200 bg-white text-ink hover:bg-stone-50'
                                }`}
                              >
                                {isKept && keptSet.size === 1
                                  ? 'Seleccionada como mejor'
                                  : 'Dejar solo esta'}
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleKeepItem(group, item.driveFileId)}
                                disabled={isKept && keptSet.size <= 1}
                                className="w-full rounded-lg px-2 py-1 text-[10px] font-medium text-ink-muted transition hover:bg-stone-100 hover:text-ink disabled:opacity-40"
                              >
                                {isKept ? 'Marcar para eliminar' : 'También conservar esta'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-stone-200/80 bg-white px-6 py-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-event-display text-2xl font-medium text-ink">
            {scanDone
              ? '¡Tu álbum está limpio!'
              : 'No se detectaron duplicados exactos'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
            {scanDone
              ? 'No encontramos fotos idénticas ni visualmente repetidas con la sensibilidad actual. Si quieres agrupar ráfagas parecidas, prueba cambiar la sensibilidad a "Amplia".'
              : 'Pulsa "Escaneo visual inteligente" arriba para buscar también copias comprimidas (como fotos reenviadas por WhatsApp) o tomas casi iguales.'}
          </p>
        </div>
      )}

      {/* Modal rápido de inspección en alta resolución */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-stone-950 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{previewItem.fileName}</p>
                <p className="text-xs text-white/70">
                  {formatBytes(previewItem.size)}
                  {previewItem.width && previewItem.height
                    ? ` • ${previewItem.width} × ${previewItem.height} px`
                    : ''}
                  {previewItem.guestName ? ` • ${previewItem.guestName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Cerrar vista previa"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center bg-black p-3">
              <img
                src={previewItem.fullImageUrl}
                alt={previewItem.fileName}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

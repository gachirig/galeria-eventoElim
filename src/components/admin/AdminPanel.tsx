import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CopyCheck,
  ExternalLink,
  Film,
  FolderKanban,
  Loader2,
  LogOut,
  Palette,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { deleteAdminMedia, fetchAdminMedia, syncAdminDrive } from '../../services/api';
import type {
  EventConfig,
  EventLimits,
  SaveEventConfigPayload,
} from '../../types/eventConfig';
import type { AdminStats as AdminStatsType, MediaItem } from '../../types/media';
import { findDuplicateGroups } from '../../utils/duplicates';
import { formatBytes, formatDateTime, getDateInputValue } from '../../utils/format';
import { AdminDuplicates } from './AdminDuplicates';
import { AdminEventSettings } from './AdminEventSettings';
import { AdminStats } from './AdminStats';
import { QrCodeModal } from './QrCodeModal';

interface AdminPanelProps {
  adminCode: string;
  eventConfig: EventConfig;
  limits: EventLimits;
  savingConfig: boolean;
  onSaveEventConfig: (payload: SaveEventConfigPayload) => Promise<EventConfig>;
  onLogout: () => void;
  onMediaChanged: () => void;
}

type AdminTab = 'media' | 'duplicates' | 'settings';

const EMPTY_STATS: AdminStatsType = {
  totalFiles: 0,
  totalPhotos: 0,
  totalVideos: 0,
  totalSizeBytes: 0,
  uniqueGuests: 0,
  guestNames: [],
};

export function AdminPanel({
  adminCode,
  eventConfig,
  limits,
  savingConfig,
  onSaveEventConfig,
  onLogout,
  onMediaChanged,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('media');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [stats, setStats] = useState<AdminStatsType>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  // Filtros del panel
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGuest, setSelectedGuest] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'image' | 'video'>('all');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminMedia(adminCode);
      setItems(res.items);
      setStats(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el listado de archivos.');
    } finally {
      setLoading(false);
    }
  }, [adminCode]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (mediaTypeFilter !== 'all' && item.mediaType !== mediaTypeFilter) {
        return false;
      }

      if (selectedGuest) {
        if (selectedGuest === '__anonymous__') {
          if (item.guestName.trim() !== '') return false;
        } else if (item.guestName.trim().toLowerCase() !== selectedGuest.toLowerCase()) {
          return false;
        }
      }

      const itemDate = getDateInputValue(item.uploadedAt);
      if (dateFrom && itemDate && itemDate < dateFrom) return false;
      if (dateTo && itemDate && itemDate > dateTo) return false;

      if (query) {
        const haystack = [item.fileName, item.guestName, item.description, item.mimeType]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [dateFrom, dateTo, items, mediaTypeFilter, searchQuery, selectedGuest]);

  const hasActiveFilters = Boolean(
    searchQuery || selectedGuest || dateFrom || dateTo || mediaTypeFilter !== 'all'
  );

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedIds.has(i.driveFileId));

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedGuest('');
    setDateFrom('');
    setDateTo('');
    setMediaTypeFilter('all');
  };

  const toggleSelect = (driveFileId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(driveFileId)) next.delete(driveFileId);
      else next.add(driveFileId);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredItems.map((i) => i.driveFileId);
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredIds));
    }
  };

  const handleDeleteFiles = async (driveFileIds: string[]) => {
    if (driveFileIds.length === 0) return;

    const confirmText =
      driveFileIds.length === 1
        ? '¿Seguro que deseas eliminar este archivo? Se eliminará también de tu Google Drive.'
        : `¿Seguro que deseas eliminar ${driveFileIds.length} archivos? Se eliminarán también de tu Google Drive.`;

    if (!window.confirm(confirmText)) return;

    setError(null);
    setNotice(null);
    setDeletingIds(new Set(driveFileIds));

    try {
      const res = await deleteAdminMedia(adminCode, driveFileIds);
      const deletedSet = new Set(res.deletedIds);
      setItems((prev) => prev.filter((item) => !deletedSet.has(item.driveFileId)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        res.deletedIds.forEach((id) => next.delete(id));
        return next;
      });
      setStats(res.stats);
      onMediaChanged();

      if (res.failedIds.length > 0) {
        setError(
          `Se eliminaron ${res.deletedIds.length} archivos, pero ${res.failedIds.length} no pudieron borrarse.`
        );
      } else {
        setNotice(
          res.deletedIds.length === 1
            ? 'Archivo eliminado de la galería y de Google Drive.'
            : `${res.deletedIds.length} archivos eliminados de la galería y de Google Drive.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el archivo.');
    } finally {
      setDeletingIds(new Set());
    }
  };

  const handleSyncDrive = async () => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await syncAdminDrive(adminCode);
      setItems(res.items);
      setStats(res.stats);
      onMediaChanged();
      setNotice(
        `Sincronización completa: ${res.added} agregados y ${res.removed} eliminados respecto a Drive.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error sincronizando con Google Drive.');
    } finally {
      setSyncing(false);
    }
  };

  const exactDuplicateGroupsCount = useMemo(
    () => findDuplicateGroups(items).length,
    [items]
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-8">
      {/* Encabezado y acciones rápidas */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-event-subtle">
            Administración
          </p>
          <h1 className="mt-1 font-event-display text-2xl font-medium text-event-main sm:text-4xl">
            Control del álbum en Drive
          </h1>
        </div>

        <div
          className={`grid gap-2 sm:flex sm:flex-wrap sm:items-center ${
            activeTab !== 'settings' ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-stone-50 sm:px-4"
          >
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Código QR</span>
          </button>

          {activeTab !== 'settings' && (
            <button
              type="button"
              onClick={handleSyncDrive}
              disabled={syncing || loading}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-stone-50 disabled:opacity-50 sm:px-4"
            >
              <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span className="truncate">{syncing ? 'Sincroniz.' : 'Sincronizar'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-stone-200 bg-stone-100 px-3 py-2 text-xs font-medium text-ink-muted transition hover:bg-stone-200 hover:text-ink sm:px-4"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {/* Navegación por pestañas del panel (3 columnas simétricas en móvil, inline en PC) */}
      <div className="grid w-full grid-cols-3 gap-1.5 rounded-2xl border border-stone-200/90 bg-white p-1.5 shadow-sm sm:inline-flex sm:w-auto">
        <button
          type="button"
          onClick={() => setActiveTab('media')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-medium transition sm:px-4 sm:py-2 sm:text-sm ${
            activeTab === 'media'
              ? 'bg-ink text-white shadow-sm'
              : 'text-ink-muted hover:bg-stone-100 hover:text-ink'
          }`}
        >
          <FolderKanban className="h-4 w-4 shrink-0" />
          <span className="truncate sm:hidden">Archivos</span>
          <span className="hidden sm:inline">Archivos y estadísticas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('duplicates')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-medium transition sm:px-4 sm:py-2 sm:text-sm ${
            activeTab === 'duplicates'
              ? 'bg-ink text-white shadow-sm'
              : 'text-ink-muted hover:bg-stone-100 hover:text-ink'
          }`}
        >
          <CopyCheck className="h-4 w-4 shrink-0" />
          <span className="truncate">Duplicados</span>
          {exactDuplicateGroupsCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                activeTab === 'duplicates'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              {exactDuplicateGroupsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-medium transition sm:px-4 sm:py-2 sm:text-sm ${
            activeTab === 'settings'
              ? 'bg-ink text-white shadow-sm'
              : 'text-ink-muted hover:bg-stone-100 hover:text-ink'
          }`}
        >
          <Palette className="h-4 w-4 shrink-0" />
          <span className="truncate sm:hidden">Ajustes</span>
          <span className="hidden sm:inline">Personalización del evento</span>
        </button>
      </div>

      {activeTab === 'settings' ? (
        <AdminEventSettings
          config={eventConfig}
          limits={limits}
          saving={savingConfig}
          onSave={onSaveEventConfig}
        />
      ) : activeTab === 'duplicates' ? (
        <>
          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Cerrar aviso">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <AdminDuplicates
            adminCode={adminCode}
            items={items}
            deleting={deletingIds.size > 0}
            onDeleteFiles={handleDeleteFiles}
          />
        </>
      ) : (
        <>
          {/* Tarjetas de estadísticas */}
          <AdminStats stats={stats} />

          {/* Mensajes de feedback */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Cerrar aviso">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Barra de filtros responsive sin desbordes */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4 text-ink shadow-sm">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
              {/* Búsqueda libre */}
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por archivo, invitado o nota..."
                  className="w-full rounded-xl border border-stone-200 bg-canvas py-2.5 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none sm:text-xs"
                />
              </div>

              {/* Filtro por invitado */}
              <select
                value={selectedGuest}
                onChange={(e) => setSelectedGuest(e.target.value)}
                aria-label="Filtrar por invitado"
                className="w-full rounded-xl border border-stone-200 bg-canvas px-3 py-2.5 text-sm text-ink focus:border-ink focus:bg-white focus:outline-none sm:text-xs"
              >
                <option value="">Todos los invitados</option>
                <option value="__anonymous__">Sin nombre (Anónimo)</option>
                {stats.guestNames.map((guest) => (
                  <option key={guest} value={guest}>
                    {guest}
                  </option>
                ))}
              </select>

              {/* Rango de fechas en 2 columnas limpias en móvil y 2 cols en desktop */}
              <div className="grid grid-cols-2 gap-2.5 lg:col-span-2">
                <div className="min-w-0">
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-ink-subtle lg:hidden">
                    Desde
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Desde fecha"
                    className="w-full min-w-0 rounded-xl border border-stone-200 bg-canvas px-2.5 py-2 text-xs text-ink focus:border-ink focus:bg-white focus:outline-none sm:px-3 sm:py-2.5"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-ink-subtle lg:hidden">
                    Hasta
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Hasta fecha"
                    className="w-full min-w-0 rounded-xl border border-stone-200 bg-canvas px-2.5 py-2 text-xs text-ink focus:border-ink focus:bg-white focus:outline-none sm:px-3 sm:py-2.5"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'image', 'video'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setMediaTypeFilter(type)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      mediaTypeFilter === type
                        ? 'bg-ink text-canvas'
                        : 'bg-stone-100 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {type === 'all' ? 'Todos' : type === 'image' ? 'Fotos' : 'Videos'}
                  </button>
                ))}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ml-1 text-xs font-medium text-ink-muted underline underline-offset-2 hover:text-ink"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-ink-muted">
                <span>
                  Mostrando <strong className="text-ink">{filteredItems.length}</strong> de{' '}
                  {items.length}
                </span>

                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteFiles(Array.from(selectedIds))}
                    disabled={deletingIds.size > 0}
                    className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar ({selectedIds.size})
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Listado de archivos: Tarjetas limpias en móvil + Tabla completa en computadora */}
          <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-ink shadow-sm">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-muted">
                <Loader2 className="h-5 w-5 animate-spin" />
                Cargando archivos desde Google Drive...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-16 text-center text-sm text-ink-muted">
                No se encontraron archivos con los filtros actuales.
              </div>
            ) : (
              <>
                {/* VISTA MÓVIL (tarjetas estructuradas sin scroll horizontal) */}
                <div className="divide-y divide-stone-100 md:hidden">
                  <div className="flex items-center justify-between bg-stone-50/80 px-4 py-2.5 text-xs text-ink-muted">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="h-4 w-4 rounded border-stone-300 text-ink focus:ring-ink"
                      />
                      Seleccionar todos ({filteredItems.length})
                    </label>
                  </div>

                  {filteredItems.map((item) => {
                    const isDeleting = deletingIds.has(item.driveFileId);
                    return (
                      <div
                        key={item.driveFileId}
                        className={`p-3.5 transition ${isDeleting ? 'opacity-45' : ''}`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${item.fileName}`}
                            checked={selectedIds.has(item.driveFileId)}
                            onChange={() => toggleSelect(item.driveFileId)}
                            disabled={isDeleting}
                            className="mt-1 h-4 w-4 shrink-0 rounded border-stone-300 text-ink focus:ring-ink"
                          />

                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                            {item.mediaType === 'video' &&
                            item.thumbnailUrl.startsWith('blob:') ? (
                              <div className="flex h-full w-full items-center justify-center bg-stone-200 text-ink-muted">
                                <Film className="h-5 w-5" />
                              </div>
                            ) : (
                              <img
                                src={item.thumbnailUrl}
                                alt={item.fileName}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            )}
                            {item.mediaType === 'video' && (
                              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-medium text-white">
                                VID
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-ink" title={item.fileName}>
                              {item.fileName}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-ink-muted">
                              {item.guestName || (
                                <span className="italic text-ink-subtle">Sin nombre</span>
                              )}
                            </p>
                            {item.description && (
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-subtle">
                                {item.description}
                              </p>
                            )}
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-subtle">
                              <span className="font-medium text-ink-muted">
                                {formatBytes(item.size)}
                              </span>
                              <span>•</span>
                              <span>{formatDateTime(item.uploadedAt)}</span>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col gap-1.5">
                            {item.webViewLink && item.webViewLink !== '#' && (
                              <a
                                href={item.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Ver en Google Drive"
                                aria-label={`Abrir ${item.fileName} en Google Drive`}
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-ink-muted hover:border-stone-300 hover:text-ink"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteFiles([item.driveFileId])}
                              disabled={isDeleting}
                              title="Eliminar de Drive"
                              aria-label={`Eliminar ${item.fileName}`}
                              className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                            >
                              {isDeleting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* VISTA COMPUTADORA (tabla completa intacta) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200/80 bg-stone-50/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="w-10 px-4 py-3.5">
                          <input
                            type="checkbox"
                            aria-label="Seleccionar todos"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAllFiltered}
                            className="h-4 w-4 rounded border-stone-300 text-ink focus:ring-ink"
                          />
                        </th>
                        <th className="px-3 py-3.5">Archivo</th>
                        <th className="px-3 py-3.5">Invitado y nota</th>
                        <th className="px-3 py-3.5">Tipo / Tamaño</th>
                        <th className="px-3 py-3.5">Subido</th>
                        <th className="px-4 py-3.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredItems.map((item) => {
                        const isDeleting = deletingIds.has(item.driveFileId);
                        return (
                          <tr
                            key={item.driveFileId}
                            className={`transition hover:bg-stone-50/70 ${
                              isDeleting ? 'opacity-45' : ''
                            }`}
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Seleccionar ${item.fileName}`}
                                checked={selectedIds.has(item.driveFileId)}
                                onChange={() => toggleSelect(item.driveFileId)}
                                disabled={isDeleting}
                                className="h-4 w-4 rounded border-stone-300 text-ink focus:ring-ink"
                              />
                            </td>

                            <td className="px-3 py-3">
                              <div className="flex items-center gap-3">
                                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                                  {item.mediaType === 'video' &&
                                  item.thumbnailUrl.startsWith('blob:') ? (
                                    <div className="flex h-full w-full items-center justify-center bg-stone-200 text-ink-muted">
                                      <Film className="h-5 w-5" />
                                    </div>
                                  ) : (
                                    <img
                                      src={item.thumbnailUrl}
                                      alt={item.fileName}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full bg-stone-100 object-cover"
                                    />
                                  )}
                                  {item.mediaType === 'video' && (
                                    <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] font-medium text-white">
                                      VID
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 max-w-[200px]">
                                  <p className="truncate font-medium text-ink" title={item.fileName}>
                                    {item.fileName}
                                  </p>
                                  <p className="truncate text-[11px] text-ink-subtle">
                                    ID: {item.driveFileId.slice(0, 12)}…
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-3">
                              <p className="font-medium text-ink">
                                {item.guestName || (
                                  <span className="font-normal italic text-ink-subtle">
                                    Sin nombre
                                  </span>
                                )}
                              </p>
                              {item.description && (
                                <p
                                  className="mt-0.5 max-w-xs truncate text-[11px] text-ink-muted"
                                  title={item.description}
                                >
                                  {item.description}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-3">
                              <p className="font-medium text-ink">{formatBytes(item.size)}</p>
                              <p className="text-[11px] text-ink-subtle">{item.mimeType}</p>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 text-ink-muted">
                              {formatDateTime(item.uploadedAt)}
                            </td>

                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {item.webViewLink && item.webViewLink !== '#' && (
                                  <a
                                    href={item.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Ver en Google Drive"
                                    className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-ink-muted transition hover:border-stone-300 hover:text-ink"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleDeleteFiles([item.driveFileId])}
                                  disabled={isDeleting}
                                  title="Eliminar de Drive"
                                  aria-label={`Eliminar ${item.fileName}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-ink-muted transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                                >
                                  {isDeleting ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <QrCodeModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        eventTitle={eventConfig.eventTitle}
      />
    </div>
  );
}

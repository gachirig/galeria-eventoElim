import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../config/env';
import { fetchGalleryPage } from '../services/api';
import type { MediaItem } from '../types/media';

export function useGallery(enabled: boolean) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGalleryPage(1, APP_CONFIG.galleryPageSize);
      setItems(res.items);
      setPage(1);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo cargar la galería del evento.'
      );
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (!enabled || loadingMore || !hasMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const nextPage = page + 1;
      const res = await fetchGalleryPage(nextPage, APP_CONFIG.galleryPageSize);
      setItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.driveFileId));
        const uniqueNext = res.items.filter((i) => !existingIds.has(i.driveFileId));
        return [...prev, ...uniqueNext];
      });
      setPage(nextPage);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando más fotos.');
    } finally {
      setLoadingMore(false);
    }
  }, [enabled, hasMore, loadingMore, page]);

  const prependUploadedItems = useCallback((newItems: MediaItem[]) => {
    if (newItems.length === 0) return;
    setItems((prev) => {
      const existingIds = new Set(prev.map((i) => i.driveFileId));
      const fresh = newItems.filter((i) => !existingIds.has(i.driveFileId));
      return [...fresh, ...prev];
    });
    setTotal((prev) => prev + newItems.length);
  }, []);

  return {
    items,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    refresh: loadInitial,
    loadMore,
    prependUploadedItems,
  };
}

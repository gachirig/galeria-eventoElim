import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../config/env';
import { fetchEventConfig, saveEventConfig } from '../services/api';
import {
  applyEventThemeToDocument,
  DEFAULT_EVENT_CONFIG,
  mergeWithDefaults,
  type EventConfig,
  type EventLimits,
  type SaveEventConfigPayload,
} from '../types/eventConfig';

const EVENT_CONFIG_CACHE_KEY = 'event_gallery_cached_event_config_v1';

function readCachedConfig(): EventConfig {
  try {
    const raw = localStorage.getItem(EVENT_CONFIG_CACHE_KEY);
    if (!raw) return { ...DEFAULT_EVENT_CONFIG };
    return mergeWithDefaults(JSON.parse(raw) as Partial<EventConfig>);
  } catch {
    return { ...DEFAULT_EVENT_CONFIG };
  }
}

function writeCachedConfig(config: EventConfig): void {
  try {
    localStorage.setItem(EVENT_CONFIG_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignorar errores de cuota/privacidad de localStorage
  }
}

export function useEventConfig() {
  const [config, setConfig] = useState<EventConfig>(() => readCachedConfig());
  const [limits, setLimits] = useState<EventLimits>({
    maxImageMb: APP_CONFIG.maxImageMb,
    maxVideoMb: APP_CONFIG.maxVideoMb,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Aplicar tema CSS variables y título del documento cada vez que cambie la configuración
  useEffect(() => {
    applyEventThemeToDocument(config);
    document.title = config.clubName
      ? `${config.eventTitle} · ${config.clubName}`
      : config.eventTitle;
  }, [config]);

  const refreshConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEventConfig();
      const merged = mergeWithDefaults(res.config);
      setConfig(merged);
      writeCachedConfig(merged);
      if (res.limits) {
        setLimits({
          maxImageMb: res.limits.maxImageMb || APP_CONFIG.maxImageMb,
          maxVideoMb: res.limits.maxVideoMb || APP_CONFIG.maxVideoMb,
        });
      }
    } catch (err) {
      // Si el backend aún no responde o está recién configurado, conservamos los defaults VITE_EVENT_*
      setError(
        err instanceof Error ? err.message : 'No se pudo cargar la configuración del evento.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const updateEventConfig = useCallback(
    async (adminCode: string, payload: SaveEventConfigPayload): Promise<EventConfig> => {
      setSaving(true);
      setError(null);
      try {
        const res = await saveEventConfig(adminCode, payload);
        const merged = mergeWithDefaults(res.config);
        setConfig(merged);
        writeCachedConfig(merged);
        if (res.limits) {
          setLimits({
            maxImageMb: res.limits.maxImageMb || APP_CONFIG.maxImageMb,
            maxVideoMb: res.limits.maxVideoMb || APP_CONFIG.maxVideoMb,
          });
        }
        return merged;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'No se pudo guardar la configuración del evento.';
        setError(message);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  return {
    config,
    limits,
    loading,
    saving,
    error,
    refreshConfig,
    updateEventConfig,
  };
}

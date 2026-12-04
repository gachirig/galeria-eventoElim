import { APP_CONFIG } from '../config/env';

export type EventThemeId = 'minimal-light' | 'elegant-dark' | 'warm' | 'corporate';
export type EventFontId = 'editorial' | 'modern' | 'classic';

export interface EventConfig {
  clubName: string;
  logoUrl: string;
  eventTitle: string;
  eventSubtitle: string;
  eventDate: string;
  welcomeText: string;
  theme: EventThemeId;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  fontFamily: EventFontId;
  publicGallery: boolean;
  requireEventCode: boolean;
  successMessage: string;
  guestNamePlaceholder: string;
  uploadButtonText: string;
  updatedAt?: string;
}

export interface EventLimits {
  maxImageMb: number;
  maxVideoMb: number;
}

export interface EventConfigResponse {
  ok: true;
  config: Partial<EventConfig>;
  limits: EventLimits;
}

export interface LogoUploadPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
}

export interface SaveEventConfigPayload {
  config: EventConfig;
  uploadAccessCode?: string;
  logoUpload?: LogoUploadPayload;
}

export interface EventThemePreset {
  id: EventThemeId;
  name: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
}

export const EVENT_THEME_PRESETS: EventThemePreset[] = [
  {
    id: 'minimal-light',
    name: 'Minimalista claro',
    description: 'Marfil limpio, elegante y luminoso',
    primaryColor: '#1C1917',
    accentColor: '#92400E',
    backgroundColor: '#FAFAF8',
  },
  {
    id: 'elegant-dark',
    name: 'Oscuro elegante',
    description: 'Galería nocturna con detalles dorados',
    primaryColor: '#F5F5F4',
    accentColor: '#D4A373',
    backgroundColor: '#121110',
  },
  {
    id: 'warm',
    name: 'Cálido editorial',
    description: 'Tonos crema y terracota acogedores',
    primaryColor: '#3B2F2F',
    accentColor: '#B45309',
    backgroundColor: '#FBF7F0',
  },
  {
    id: 'corporate',
    name: 'Corporativo',
    description: 'Azul marino sobrio y profesional',
    primaryColor: '#0F172A',
    accentColor: '#1D4ED8',
    backgroundColor: '#F8FAFC',
  },
];

export interface EventFontPreset {
  id: EventFontId;
  name: string;
  sample: string;
  displayStack: string;
  bodyStack: string;
}

export const EVENT_FONT_PRESETS: EventFontPreset[] = [
  {
    id: 'editorial',
    name: 'Editorial (Cormorant + Jakarta)',
    sample: 'Serif fina con interfaz limpia',
    displayStack: '"Cormorant Garamond", Georgia, Cambria, serif',
    bodyStack: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'modern',
    name: 'Moderna (Plus Jakarta Sans)',
    sample: 'Geométrica, minimalista y actual',
    displayStack: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    bodyStack: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'classic',
    name: 'Clásica (Playfair + Lato)',
    sample: 'Elegancia clásica para celebraciones',
    displayStack: '"Playfair Display", Georgia, serif',
    bodyStack: '"Lato", system-ui, -apple-system, sans-serif',
  },
];

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  clubName: '',
  logoUrl: '',
  eventTitle: APP_CONFIG.eventTitle,
  eventSubtitle: APP_CONFIG.eventSubtitle,
  eventDate: APP_CONFIG.eventDate,
  welcomeText: '',
  theme: 'minimal-light',
  primaryColor: '#1C1917',
  accentColor: '#92400E',
  backgroundColor: '#FAFAF8',
  fontFamily: 'editorial',
  publicGallery: APP_CONFIG.enablePublicGallery,
  requireEventCode: APP_CONFIG.requireEventCode,
  successMessage: 'Tus fotos ya están en el álbum',
  guestNamePlaceholder: 'Ej. María y Carlos',
  uploadButtonText: 'Subir fotos y videos',
};

export function isValidHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function isSafeLogoUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 1000) return false;
  return /^https:\/\/[^\s"'<>]+$/i.test(trimmed);
}

/**
 * Fusiona la configuración recibida del backend con los valores por defecto de VITE_EVENT_*.
 */
export function mergeWithDefaults(partial?: Partial<EventConfig> | null): EventConfig {
  if (!partial) return { ...DEFAULT_EVENT_CONFIG };

  return {
    clubName: partial.clubName ?? DEFAULT_EVENT_CONFIG.clubName,
    logoUrl: partial.logoUrl && isSafeLogoUrl(partial.logoUrl) ? partial.logoUrl : '',
    eventTitle: partial.eventTitle?.trim() || DEFAULT_EVENT_CONFIG.eventTitle,
    eventSubtitle: partial.eventSubtitle?.trim() || DEFAULT_EVENT_CONFIG.eventSubtitle,
    eventDate: partial.eventDate !== undefined ? partial.eventDate : DEFAULT_EVENT_CONFIG.eventDate,
    welcomeText: partial.welcomeText ?? DEFAULT_EVENT_CONFIG.welcomeText,
    theme:
      partial.theme && EVENT_THEME_PRESETS.some((t) => t.id === partial.theme)
        ? partial.theme
        : DEFAULT_EVENT_CONFIG.theme,
    primaryColor:
      partial.primaryColor && isValidHexColor(partial.primaryColor)
        ? partial.primaryColor
        : DEFAULT_EVENT_CONFIG.primaryColor,
    accentColor:
      partial.accentColor && isValidHexColor(partial.accentColor)
        ? partial.accentColor
        : DEFAULT_EVENT_CONFIG.accentColor,
    backgroundColor:
      partial.backgroundColor && isValidHexColor(partial.backgroundColor)
        ? partial.backgroundColor
        : DEFAULT_EVENT_CONFIG.backgroundColor,
    fontFamily:
      partial.fontFamily && EVENT_FONT_PRESETS.some((f) => f.id === partial.fontFamily)
        ? partial.fontFamily
        : DEFAULT_EVENT_CONFIG.fontFamily,
    publicGallery:
      partial.publicGallery !== undefined
        ? Boolean(partial.publicGallery)
        : DEFAULT_EVENT_CONFIG.publicGallery,
    requireEventCode:
      partial.requireEventCode !== undefined
        ? Boolean(partial.requireEventCode)
        : DEFAULT_EVENT_CONFIG.requireEventCode,
    successMessage: partial.successMessage?.trim() || DEFAULT_EVENT_CONFIG.successMessage,
    guestNamePlaceholder:
      partial.guestNamePlaceholder?.trim() || DEFAULT_EVENT_CONFIG.guestNamePlaceholder,
    uploadButtonText: partial.uploadButtonText?.trim() || DEFAULT_EVENT_CONFIG.uploadButtonText,
    updatedAt: partial.updatedAt,
  };
}

function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const linear = [r, g, b].map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/**
 * Aplica los colores y tipografía configurados como CSS variables en :root.
 * Calcula automáticamente texto y superficies legibles para temas oscuros o claros.
 */
export function applyEventThemeToDocument(config: EventConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const bg = isValidHexColor(config.backgroundColor)
    ? config.backgroundColor
    : DEFAULT_EVENT_CONFIG.backgroundColor;
  const primary = isValidHexColor(config.primaryColor)
    ? config.primaryColor
    : DEFAULT_EVENT_CONFIG.primaryColor;
  const accent = isValidHexColor(config.accentColor)
    ? config.accentColor
    : DEFAULT_EVENT_CONFIG.accentColor;

  const isDarkBg = getRelativeLuminance(bg) < 0.28;
  const isLightPrimary = getRelativeLuminance(primary) > 0.45;
  const fontPreset =
    EVENT_FONT_PRESETS.find((f) => f.id === config.fontFamily) ?? EVENT_FONT_PRESETS[0];

  root.style.setProperty('--color-bg', bg);
  root.style.setProperty('--color-primary', primary);
  root.style.setProperty('--color-primary-contrast', isLightPrimary ? '#1C1917' : '#FAFAF8');
  root.style.setProperty('--color-accent', accent);
  root.style.setProperty('--color-surface', isDarkBg ? '#1D1B1A' : '#FFFFFF');
  root.style.setProperty('--color-surface-subtle', isDarkBg ? '#292624' : '#F5F5F4');
  root.style.setProperty('--color-text', isDarkBg ? '#F5F5F4' : '#1C1917');
  root.style.setProperty('--color-text-muted', isDarkBg ? '#D6D3D1' : '#57534E');
  root.style.setProperty('--color-text-subtle', isDarkBg ? '#A8A29E' : '#78716C');
  root.style.setProperty('--color-border', isDarkBg ? '#332F2D' : '#E7E5E4');
  root.style.setProperty('--font-display', fontPreset.displayStack);
  root.style.setProperty('--font-body', fontPreset.bodyStack);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', bg);
  }
}

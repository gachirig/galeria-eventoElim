import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  KeyRound,
  Loader2,
  Palette,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { fileToBase64 } from '../../services/api';
import {
  EVENT_FONT_PRESETS,
  EVENT_THEME_PRESETS,
  isSafeLogoUrl,
  isValidHexColor,
  type EventConfig,
  type EventFontId,
  type EventLimits,
  type EventThemeId,
  type LogoUploadPayload,
  type SaveEventConfigPayload,
} from '../../types/eventConfig';
import { getInitials } from '../../utils/format';

interface AdminEventSettingsProps {
  config: EventConfig;
  limits: EventLimits;
  saving: boolean;
  onSave: (payload: SaveEventConfigPayload) => Promise<EventConfig>;
}

const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;

export function AdminEventSettings({
  config,
  limits,
  saving,
  onSave,
}: AdminEventSettingsProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<EventConfig>(config);
  const [uploadAccessCode, setUploadAccessCode] = useState('');
  const [showUploadCode, setShowUploadCode] = useState(false);
  const [pendingLogoUpload, setPendingLogoUpload] = useState<LogoUploadPayload | null>(null);
  const [pendingLogoPreview, setPendingLogoPreview] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Sincronizar borrador si cambia la configuración remota
  useEffect(() => {
    setDraft(config);
  }, [config]);

  const updateField = <K extends keyof EventConfig>(key: K, value: EventConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSavedNotice(null);
  };

  const handleSelectTheme = (themeId: EventThemeId) => {
    const preset = EVENT_THEME_PRESETS.find((t) => t.id === themeId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      theme: themeId,
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      backgroundColor: preset.backgroundColor,
    }));
    setSavedNotice(null);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setError('El logo debe ser una imagen PNG, JPG, WEBP o GIF (SVG deshabilitado por seguridad).');
      return;
    }

    if (file.size > MAX_LOGO_SIZE_BYTES) {
      setError('La imagen del logo no puede superar los 2 MB.');
      return;
    }

    try {
      const base64Data = await fileToBase64(file);
      setPendingLogoUpload({
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      });
      setPendingLogoPreview(`data:${file.type};base64,${base64Data}`);
      setSavedNotice(null);
    } catch {
      setError('No se pudo leer la imagen del logo seleccionada.');
    }
  };

  const handleRemoveLogo = () => {
    setPendingLogoUpload(null);
    setPendingLogoPreview('');
    updateField('logoUrl', '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    if (!draft.eventTitle.trim()) {
      setError('El título del evento es obligatorio.');
      return;
    }

    if (
      !isValidHexColor(draft.primaryColor) ||
      !isValidHexColor(draft.accentColor) ||
      !isValidHexColor(draft.backgroundColor)
    ) {
      setError('Los colores personalizados deben usar formato hexadecimal válido (#RRGGBB).');
      return;
    }

    if (!pendingLogoUpload && draft.logoUrl.trim() && !isSafeLogoUrl(draft.logoUrl)) {
      setError('La URL del logo debe comenzar por https:// y no contener caracteres inválidos.');
      return;
    }

    if (draft.requireEventCode && !config.requireEventCode && !uploadAccessCode.trim()) {
      setError('Introduce un código de acceso para invitados antes de activar esta restricción.');
      return;
    }

    try {
      await onSave({
        config: {
          ...draft,
          clubName: draft.clubName.trim(),
          logoUrl: draft.logoUrl.trim(),
          eventTitle: draft.eventTitle.trim(),
          eventSubtitle: draft.eventSubtitle.trim(),
          eventDate: draft.eventDate.trim(),
          welcomeText: draft.welcomeText.trim(),
          successMessage: draft.successMessage.trim() || 'Tus fotos ya están en el álbum',
          guestNamePlaceholder: draft.guestNamePlaceholder.trim() || 'Ej. María y Carlos',
          uploadButtonText: draft.uploadButtonText.trim() || 'Subir fotos y videos',
        },
        uploadAccessCode: uploadAccessCode.trim() || undefined,
        logoUpload: pendingLogoUpload || undefined,
      });

      setPendingLogoUpload(null);
      setPendingLogoPreview('');
      setUploadAccessCode('');
      setSavedNotice('Configuración guardada y aplicada al álbum del evento.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    }
  };

  const previewLogo = pendingLogoPreview || draft.logoUrl;
  const initials = getInitials(draft.clubName || draft.eventTitle || 'EV');
  const activeFontPreset =
    EVENT_FONT_PRESETS.find((f) => f.id === draft.fontFamily) || EVENT_FONT_PRESETS[0];

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Mensajes de estado */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Vista previa en vivo del encabezado y hero */}
      <div className="overflow-hidden rounded-2xl border border-stone-200/90 shadow-sm">
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-stone-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Vista previa en vivo
          </span>
          <span>Tema: {EVENT_THEME_PRESETS.find((t) => t.id === draft.theme)?.name}</span>
        </div>

        <div
          className="p-6 text-center transition-colors duration-200"
          style={{
            backgroundColor: isValidHexColor(draft.backgroundColor)
              ? draft.backgroundColor
              : '#FAFAF8',
            fontFamily: activeFontPreset.bodyStack,
          }}
        >
          <div className="mx-auto flex max-w-md flex-col items-center">
            {previewLogo ? (
              <img
                src={previewLogo}
                alt={draft.clubName || draft.eventTitle}
                className="h-14 w-14 rounded-2xl border border-black/10 bg-white/90 object-contain p-1 shadow-sm"
              />
            ) : (
              <div
                className="flex h-14 w-14 items-center justify-center rounded-2xl text-base font-semibold shadow-sm"
                style={{
                  backgroundColor: isValidHexColor(draft.primaryColor)
                    ? draft.primaryColor
                    : '#1C1917',
                  color:
                    draft.theme === 'elegant-dark' && draft.primaryColor === '#F5F5F4'
                      ? '#1C1917'
                      : '#FFFFFF',
                }}
              >
                {initials}
              </div>
            )}

            {draft.clubName && (
              <p
                className="mt-2.5 text-[11px] font-semibold uppercase tracking-[0.18em]"
                style={{
                  color: isValidHexColor(draft.accentColor) ? draft.accentColor : '#92400E',
                }}
              >
                {draft.clubName}
              </p>
            )}

            <h3
              className="mt-1 text-2xl font-medium sm:text-3xl"
              style={{
                fontFamily: activeFontPreset.displayStack,
                color: draft.theme === 'elegant-dark' ? '#F5F5F4' : '#1C1917',
              }}
            >
              {draft.eventTitle || 'Título del evento'}
            </h3>

            <p
              className="mt-1 text-xs"
              style={{
                color: draft.theme === 'elegant-dark' ? '#D6D3D1' : '#57534E',
              }}
            >
              {draft.eventSubtitle || 'Subtítulo del evento'}
            </p>

            <span
              className="mt-4 inline-flex items-center rounded-full px-5 py-2 text-xs font-medium shadow-sm"
              style={{
                backgroundColor: isValidHexColor(draft.primaryColor)
                  ? draft.primaryColor
                  : '#1C1917',
                color:
                  draft.theme === 'elegant-dark' && draft.primaryColor === '#F5F5F4'
                    ? '#1C1917'
                    : '#FFFFFF',
              }}
            >
              {draft.uploadButtonText || 'Subir fotos y videos'}
            </span>
          </div>
        </div>
      </div>

      {/* 1. IDENTIDAD */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-ink-muted" />
          <h2 className="font-serif text-xl font-medium text-ink">1. Identidad del evento</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Logo del club */}
          <div className="sm:col-span-2 rounded-2xl border border-stone-200/80 bg-canvas p-4">
            <label className="block text-xs font-medium text-ink-muted">
              Logo del club o evento
            </label>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white">
                {previewLogo ? (
                  <img
                    src={previewLogo}
                    alt="Logo"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <span className="font-serif text-xl font-semibold text-ink">{initials}</span>
                )}
              </div>

              <div className="flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-ink transition hover:bg-stone-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Subir imagen
                  </button>

                  {previewLogo && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Usar iniciales
                    </button>
                  )}

                  {pendingLogoUpload && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Logo listo para guardar ({pendingLogoUpload.fileName})
                    </span>
                  )}
                </div>

                <input
                  type="url"
                  value={draft.logoUrl}
                  onChange={(e) => {
                    setPendingLogoUpload(null);
                    setPendingLogoPreview('');
                    updateField('logoUrl', e.target.value);
                  }}
                  placeholder="O pega una URL pública https://..."
                  className="w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
                />
                <p className="text-[11px] text-ink-subtle">
                  Si no configuras un logo, se mostrará un emblema elegante con las iniciales (
                  {initials}). Formatos admitidos: PNG, JPG, WEBP o GIF (máx. 2 MB).
                </p>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="cfg-club-name" className="block text-xs font-medium text-ink-muted">
              Nombre del club / organización
            </label>
            <input
              id="cfg-club-name"
              type="text"
              maxLength={100}
              value={draft.clubName}
              onChange={(e) => updateField('clubName', e.target.value)}
              placeholder="Ej. Comunidad San Lucas"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cfg-event-date" className="block text-xs font-medium text-ink-muted">
              Fecha del evento
            </label>
            <input
              id="cfg-event-date"
              type="text"
              maxLength={80}
              value={draft.eventDate}
              onChange={(e) => updateField('eventDate', e.target.value)}
              placeholder="Ej. 14 de Diciembre, 2026"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cfg-event-title" className="block text-xs font-medium text-ink-muted">
              Título del evento *
            </label>
            <input
              id="cfg-event-title"
              type="text"
              required
              maxLength={120}
              value={draft.eventTitle}
              onChange={(e) => updateField('eventTitle', e.target.value)}
              placeholder="Ej. Encuentro Anual 2026"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cfg-event-subtitle" className="block text-xs font-medium text-ink-muted">
              Subtítulo
            </label>
            <input
              id="cfg-event-subtitle"
              type="text"
              maxLength={240}
              value={draft.eventSubtitle}
              onChange={(e) => updateField('eventSubtitle', e.target.value)}
              placeholder="Comparte tus fotos y videos en calidad original"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cfg-welcome-text" className="block text-xs font-medium text-ink-muted">
              Texto de bienvenida <span className="font-normal text-ink-subtle">(opcional)</span>
            </label>
            <textarea
              id="cfg-welcome-text"
              rows={2}
              maxLength={500}
              value={draft.welcomeText}
              onChange={(e) => updateField('welcomeText', e.target.value)}
              placeholder="Gracias por acompañarnos. Sube tus momentos favoritos para conservarlos juntos."
              className="mt-1.5 w-full resize-none rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 2. APARIENCIA */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Palette className="h-4 w-4 text-ink-muted" />
          <h2 className="font-serif text-xl font-medium text-ink">2. Apariencia y tipografía</h2>
        </div>

        {/* Temas predefinidos */}
        <div>
          <span className="block text-xs font-medium text-ink-muted">Temas predefinidos</span>
          <div className="mt-2.5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {EVENT_THEME_PRESETS.map((preset) => {
              const selected = draft.theme === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectTheme(preset.id)}
                  className={`relative rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-ink bg-stone-50 ring-2 ring-ink/15'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  {selected && (
                    <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-5 w-5 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.backgroundColor }}
                    />
                    <span
                      className="h-5 w-5 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span
                      className="h-5 w-5 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                  </div>
                  <p className="mt-2.5 text-xs font-semibold text-ink">{preset.name}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-subtle">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Colores personalizados */}
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {(
            [
              { key: 'primaryColor', label: 'Color primario (botones)' },
              { key: 'accentColor', label: 'Color de acento' },
              { key: 'backgroundColor', label: 'Color de fondo' },
            ] as const
          ).map(({ key, label }) => (
            <div key={key} className="rounded-xl border border-stone-200/80 bg-canvas p-3">
              <label htmlFor={`color-${key}`} className="block text-xs font-medium text-ink-muted">
                {label}
              </label>
              <div className="mt-2 flex items-center gap-2.5">
                <input
                  id={`color-${key}`}
                  type="color"
                  value={isValidHexColor(draft[key]) ? draft[key] : '#1C1917'}
                  onChange={(e) => updateField(key, e.target.value.toUpperCase())}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-stone-300 bg-white p-0.5"
                />
                <input
                  type="text"
                  maxLength={7}
                  value={draft[key]}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs text-ink uppercase focus:border-ink focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Tipografía */}
        <div className="mt-5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Type className="h-3.5 w-3.5" />
            Tipografía
          </span>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
            {EVENT_FONT_PRESETS.map((font) => {
              const selected = draft.fontFamily === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => updateField('fontFamily', font.id as EventFontId)}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-ink bg-stone-50 ring-2 ring-ink/15'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <p
                    className="text-lg font-medium text-ink"
                    style={{ fontFamily: font.displayStack }}
                  >
                    Recuerdos 2026
                  </p>
                  <p className="mt-1 text-xs font-medium text-ink">{font.name}</p>
                  <p className="mt-0.5 text-[11px] text-ink-subtle">{font.sample}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. COMPORTAMIENTO DE SUBIDA */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-ink-muted" />
          <h2 className="font-serif text-xl font-medium text-ink">3. Comportamiento de subida</h2>
        </div>

        <div className="space-y-4">
          {/* Galería pública */}
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-stone-200/80 bg-canvas p-4">
            <div>
              <p className="text-sm font-medium text-ink">Galería pública visible para invitados</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Si la desactivas, los invitados solo podrán subir archivos pero no ver las fotos de
                otros asistentes.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.publicGallery}
              onChange={(e) => updateField('publicGallery', e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-stone-300 text-ink focus:ring-ink"
            />
          </label>

          {/* Código de invitación para invitados */}
          <div className="rounded-xl border border-stone-200/80 bg-canvas p-4">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">
                  Requerir código de acceso para invitados (UPLOAD_ACCESS_CODE)
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Solicita una palabra o PIN sencillo antes de permitir subir fotos al álbum.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.requireEventCode}
                onChange={(e) => updateField('requireEventCode', e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-stone-300 text-ink focus:ring-ink"
              />
            </label>

            {draft.requireEventCode && (
              <div className="mt-3.5 border-t border-stone-200/70 pt-3.5">
                <label
                  htmlFor="cfg-upload-code"
                  className="block text-xs font-medium text-ink-muted"
                >
                  {config.requireEventCode
                    ? 'Nuevo código para invitados (dejar vacío para conservar el actual)'
                    : 'Código para invitados'}
                </label>
                <div className="relative mt-1.5 w-full max-w-xs">
                  <input
                    id="cfg-upload-code"
                    type={showUploadCode ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={64}
                    value={uploadAccessCode}
                    onChange={(e) => setUploadAccessCode(e.target.value)}
                    placeholder={
                      config.requireEventCode
                        ? '•••••••• (ya configurado en el servidor)'
                        : 'Ej. BODA2026'
                    }
                    className="w-full rounded-xl border border-stone-200 bg-white py-2.5 pl-3.5 pr-10 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUploadCode((prev) => !prev)}
                    aria-label={showUploadCode ? 'Ocultar código' : 'Mostrar código'}
                    title={showUploadCode ? 'Ocultar código' : 'Mostrar código'}
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-stone-100 hover:text-ink"
                  >
                    {showUploadCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Límites de tamaño (solo lectura, vienen del backend) */}
          <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-ink-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            <div className="min-w-0">
              <p className="font-medium text-ink">
                Límites de archivo configurados en el backend (solo lectura)
              </p>
              <p className="mt-0.5 leading-relaxed">
                Fotos: <strong>{limits.maxImageMb} MB</strong> máximo por archivo • Videos:{' '}
                <strong>{limits.maxVideoMb} MB</strong> máximo por archivo. Para modificarlos, edita{' '}
                <code className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[11px]">
                  MAX_IMAGE_MB
                </code>{' '}
                o{' '}
                <code className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[11px]">
                  MAX_VIDEO_MB
                </code>{' '}
                en Propiedades del script.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. TEXTOS DE INTERFAZ */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Type className="h-4 w-4 text-ink-muted" />
          <h2 className="font-serif text-xl font-medium text-ink">4. Textos de la interfaz</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="cfg-success-msg" className="block text-xs font-medium text-ink-muted">
              Mensaje de éxito al finalizar subida
            </label>
            <input
              id="cfg-success-msg"
              type="text"
              maxLength={160}
              value={draft.successMessage}
              onChange={(e) => updateField('successMessage', e.target.value)}
              placeholder="Tus fotos ya están en el álbum"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cfg-guest-ph" className="block text-xs font-medium text-ink-muted">
              Placeholder del nombre del invitado
            </label>
            <input
              id="cfg-guest-ph"
              type="text"
              maxLength={100}
              value={draft.guestNamePlaceholder}
              onChange={(e) => updateField('guestNamePlaceholder', e.target.value)}
              placeholder="Ej. María y Carlos"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cfg-upload-btn" className="block text-xs font-medium text-ink-muted">
              Texto del botón principal de subida
            </label>
            <input
              id="cfg-upload-btn"
              type="text"
              maxLength={60}
              value={draft.uploadButtonText}
              onChange={(e) => updateField('uploadButtonText', e.target.value)}
              placeholder="Subir fotos y videos"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Botón guardar */}
      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas shadow-sm transition hover:bg-stone-800 disabled:opacity-60 sm:w-auto"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Guardando cambios...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Guardar personalización
            </>
          )}
        </button>
      </div>
    </form>
  );
}

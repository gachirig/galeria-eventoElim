import { useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { APP_CONFIG } from '../../config/env';
import { verifyAdminCode } from '../../services/api';
import { DEMO_ADMIN_CODE } from '../../services/mockApi';

interface AdminLoginProps {
  onAuthenticated: (adminCode: string) => void;
}

export function AdminLogin({ onAuthenticated }: AdminLoginProps) {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Introduce tu código de acceso.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await verifyAdminCode(trimmed);
      onAuthenticated(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código de acceso incorrecto.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[65vh] max-w-md flex-col justify-center px-4 py-10 sm:py-12">
      <div className="rounded-3xl border border-stone-200/80 bg-white p-6 text-ink shadow-sm sm:p-9">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-ink">
          <Lock className="h-5 w-5" strokeWidth={1.75} />
        </div>

        <h1 className="mt-5 text-center font-event-display text-3xl font-medium text-ink">
          Panel del organizador
        </h1>
        <p className="mt-2 text-center text-sm text-ink-muted">
          Introduce el código de acceso configurado en tu backend de Google Apps Script.
        </p>

        {APP_CONFIG.isDemoMode && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-center text-xs text-amber-900">
            Modo demo activo — código de prueba:{' '}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-semibold">
              {DEMO_ADMIN_CODE}
            </code>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="admin-code-input" className="block text-xs font-medium text-ink-muted">
              Código de acceso
            </label>
            <div className="relative mt-1.5">
              <input
                id="admin-code-input"
                type={showCode ? 'text' : 'password'}
                autoFocus
                autoComplete="current-password"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={loading}
                placeholder="Escribe tu contraseña"
                className="w-full rounded-xl border border-stone-200 bg-canvas py-3 pl-4 pr-11 text-base text-ink placeholder:text-ink-subtle focus:border-ink focus:bg-white focus:outline-none disabled:opacity-60 sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowCode((prev) => !prev)}
                aria-label={showCode ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showCode ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-stone-200/70 hover:text-ink"
              >
                {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-canvas transition hover:bg-stone-800 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Verificando...
              </>
            ) : (
              <>
                Ingresar al panel
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

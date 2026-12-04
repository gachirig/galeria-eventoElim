interface FooterProps {
  onNavigateAdmin: () => void;
  isAdminView: boolean;
}

export function Footer({ onNavigateAdmin, isAdminView }: FooterProps) {
  return (
    <footer className="mt-20 border-t border-event py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:px-6 sm:text-left">
        <p className="text-xs text-event-subtle">
          Tus fotos y videos se conservan en su calidad original en el álbum privado del evento.
        </p>
        {!isAdminView && (
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="text-xs font-medium text-event-muted underline-offset-4 transition hover:text-event-main hover:underline"
          >
            Acceso organizador
          </button>
        )}
      </div>
    </footer>
  );
}

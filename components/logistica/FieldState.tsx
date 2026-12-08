import { AlertCircle, Inbox, Loader2 } from "lucide-react";

export function FieldLoading({ label = "Cargando datos…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--logistica-muted)]">
      <Loader2 className="size-4 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function FieldEmpty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-4 py-10 text-center">
      <Inbox className="mx-auto size-8 text-[var(--logistica-faint)]" />
      <h2 className="mt-3 font-heading text-base font-semibold text-[var(--logistica-ink)]">
        {title}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--logistica-muted)]">
        {description}
      </p>
    </div>
  );
}

export function FieldError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-[var(--logistica-error)]/35 bg-[var(--logistica-error-soft)] px-4 py-3 text-sm text-[var(--logistica-on-error-soft)]">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--logistica-error)]" />
      <div className="min-w-0 flex-1">
        <span>{message}</span>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 block text-xs font-semibold underline-offset-2 hover:underline"
          >
            Reintentar
          </button>
        ) : null}
      </div>
    </div>
  );
}

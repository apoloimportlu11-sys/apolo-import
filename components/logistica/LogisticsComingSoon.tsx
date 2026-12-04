import Link from "next/link";

export default function LogisticsComingSoon({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto max-w-xl">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
        Fase 1 · Cascarón
      </p>
      <h1 className="mt-2 font-heading text-2xl font-bold tracking-tight sm:text-3xl">
        {title}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--logistica-muted)] sm:text-base">
        {description}
      </p>
      <div className="mt-6 rounded-2xl border border-dashed border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-4 py-5 text-sm text-[var(--logistica-muted)]">
        Contenido operativo en fases siguientes. La navegación y los permisos
        de esta ruta ya están activos.
      </div>
      <Link
        href="/logistica"
        className="mt-6 inline-flex text-sm font-semibold text-[var(--logistica-accent)] underline-offset-2 hover:underline"
      >
        Volver al dashboard
      </Link>
    </div>
  );
}

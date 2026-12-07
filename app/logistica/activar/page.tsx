import Link from "next/link";

export default function ActivarCuentaPage() {
  return (
    <main className="logistica-layout-root flex min-h-screen items-center justify-center bg-[var(--logistica-canvas)] px-4 py-10 text-[var(--logistica-ink)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">Apolo Logística</p>
        <h1 className="mt-2 font-heading text-2xl font-bold tracking-tight">Tu clave la entrega el administrador</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--logistica-muted)]">
          Entra a la app del vendedor con el usuario permanente y la clave que te mostraron al crear la ficha.
          Ahí confirmas tu teléfono y subes la foto. El nombre y el DNI ya están en la ficha y no se editan.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--logistica-muted)]">
          Si perdiste la clave, pide una nueva en Vendedores. La anterior deja de servir.
        </p>
        <Link
          href="/logistica/login"
          className="mt-5 inline-flex h-10 items-center rounded-md bg-[var(--logistica-cta)] px-4 text-sm font-semibold text-[var(--logistica-on-cta)]"
        >
          Ir al ingreso web
        </Link>
      </div>
    </main>
  );
}

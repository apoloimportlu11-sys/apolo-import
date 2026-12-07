"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { resolveStaffRole } from "@/lib/admin-role";
import {
  defaultLogisticsPath,
  isLogisticsRole,
} from "@/lib/logistics-access";
import { identifierToEmail } from "@/lib/logistics/staff-login-code";
function safeLogisticsNext(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/logistica")) return null;
  if (raw.startsWith("//")) return null;
  if (raw.startsWith("/logistica/login")) return null;
  return raw;
}

export default function LogisticsLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createBrowserSupabase();
  const nextPath = useMemo(
    () => safeLogisticsNext(searchParams.get("next")),
    [searchParams]
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const redirectTo = nextPath
        ? `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`
        : `${origin}/auth/callback?next=${encodeURIComponent("/logistica")}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });
      if (error) {
        setLoading(false);
        setErrorMessage(error.message);
      }
    } catch (err: unknown) {
      setLoading(false);
      setErrorMessage(
        (err instanceof Error ? err.message : undefined) ||
          "Error al conectar con Google"
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    const cleanEmail = identifierToEmail(email);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (!error && data?.session) {
      try {
        await fetch("/api/auth/set-cookie", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_in: data.session.expires_at
              ? Math.max(
                  60,
                  data.session.expires_at - Math.floor(Date.now() / 1000)
                )
              : undefined,
          }),
        });
      } catch (err) {
        console.error("Failed to set server cookies", err);
      }

      const staffRole = await resolveStaffRole(supabase, data.user);
      if (!isLogisticsRole(staffRole)) {
        setLoading(false);
        setErrorMessage(
          "Tu cuenta no tiene acceso a la plataforma de campo. Contacta al administrador."
        );
        return;
      }

      router.replace(nextPath || defaultLogisticsPath(staffRole));
      router.refresh();
      return;
    }

    setLoading(false);
    setErrorMessage(
      error?.message === "Invalid login credentials"
        ? "Credenciales incorrectas. Verifica el código y la contraseña."
        : error?.message || "No se pudo iniciar sesión."
    );
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-5">
        <Link
          href="/"
          className="text-sm text-[var(--logistica-muted)] underline-offset-2 hover:text-[var(--logistica-ink)] hover:underline"
        >
          Volver a la tienda
        </Link>
      </div>

      <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-6 shadow-sm sm:p-8">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center overflow-hidden rounded-md bg-black p-0.5">
            <Image
              src="/icon.png"
              alt="Apolo Lubricants"
              width={40}
              height={40}
              className="h-full w-full object-contain"
              unoptimized
              priority
            />
          </div>
          <div>
            <p className="font-heading text-[15px] font-semibold tracking-tight text-[var(--logistica-brand-title)]">
              APOLO LOGÍSTICA
            </p>
            <p className="text-xs text-[var(--logistica-muted)]">
              Apolo Lubricantes
            </p>
          </div>
        </div>

        <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--logistica-ink)]">
          Iniciar sesión
        </h1>
        <p className="mt-2 text-sm text-[var(--logistica-muted)]">
          Acceso para administrador, supervisor y vendedor. Misma cuenta de
          Apolo.
        </p>

        {errorMessage ? (
          <div className="mt-4 flex items-start gap-2 rounded border border-[var(--logistica-error)]/35 bg-[var(--logistica-error-soft)] p-3 text-xs text-[var(--logistica-on-error-soft)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--logistica-error)]" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded border border-[var(--logistica-line)] bg-[var(--logistica-chip)] px-4 py-2.5 text-sm font-semibold text-[var(--logistica-on-chip)] transition hover:bg-[var(--logistica-subtle)] disabled:opacity-50"
        >
          Continuar con Google
        </button>

        <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wide text-[var(--logistica-muted)]">
          <span className="h-px flex-1 bg-[var(--logistica-line)]" />
          o con código
          <span className="h-px flex-1 bg-[var(--logistica-line)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--logistica-muted)]">
              Código o correo
            </span>
            <input
              type="text"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded border border-[var(--logistica-line)] bg-[var(--logistica-input)] px-3 py-2.5 text-sm text-[var(--logistica-ink)] outline-none focus:border-[var(--logistica-primary)] focus:ring-1 focus:ring-[var(--logistica-primary)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--logistica-muted)]">
              Contraseña
            </span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-[var(--logistica-line)] bg-[var(--logistica-input)] px-3 py-2.5 pr-11 text-sm text-[var(--logistica-ink)] outline-none focus:border-[var(--logistica-primary)] focus:ring-1 focus:ring-[var(--logistica-primary)]"
              />
              <button
                type="button"
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-[var(--logistica-muted)]"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded bg-[var(--logistica-cta)] px-4 py-2.5 text-sm font-semibold text-[var(--logistica-on-cta)] transition hover:opacity-95 disabled:opacity-60"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : null}
            Entrar
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--logistica-muted)]">
          ¿Panel de almacén y catálogo?{" "}
          <Link
            href="/admin-login"
            className="font-semibold text-[var(--logistica-red)] underline-offset-2 hover:underline"
          >
            Ir a administración
          </Link>
        </p>
      </div>
    </div>
  );
}

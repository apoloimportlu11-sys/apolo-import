"use client";

import { Suspense, useLayoutEffect } from "react";
import LogisticsLoginForm from "@/components/logistica/LogisticsLoginForm";
import {
  applyLogisticsTheme,
  readLogisticsThemeChoice,
  releaseLogisticsTheme,
} from "@/lib/logistics-theme";

function LoginTheme() {
  useLayoutEffect(() => {
    applyLogisticsTheme(readLogisticsThemeChoice());
    document.documentElement.classList.add("logistica-layout-active");
    return () => {
      document.documentElement.classList.remove("logistica-layout-active");
      releaseLogisticsTheme();
    };
  }, []);
  return null;
}

export default function LogisticaLoginPage() {
  return (
    <main className="logistica-layout-root relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--logistica-canvas)] px-4 py-10 text-[var(--logistica-ink)]">
      <LoginTheme />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-16 h-64 w-64 rounded-full bg-[var(--logistica-navy)]/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 bottom-10 h-72 w-72 rounded-full bg-[var(--logistica-red)]/10 blur-3xl"
      />
      <Suspense
        fallback={
          <div className="text-sm text-[var(--logistica-muted)]">Cargando…</div>
        }
      >
        <LogisticsLoginForm />
      </Suspense>
    </main>
  );
}

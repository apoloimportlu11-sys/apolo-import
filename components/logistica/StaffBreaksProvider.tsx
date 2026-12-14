"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import {
  breakOverdueMinutes,
  fetchStaffBreaks,
  formatBreakClock,
  isBreakActive,
  type StaffBreak,
} from "@/lib/logistics/staff-breaks";

type StaffBreaksValue = {
  breaks: StaffBreak[];
  /** Quienes están en receso ahora mismo. */
  active: StaffBreak[];
  /** Último receso de hoy por persona (activo o terminado). */
  byUser: Map<string, StaffBreak>;
  schemaMissing: boolean;
  loading: boolean;
  /** Reloj interno (ms) que se actualiza cada 15 s para cuentas regresivas. */
  now: number;
  refresh: () => Promise<void>;
};

const StaffBreaksContext = createContext<StaffBreaksValue | null>(null);

const POLL_MS = 30_000;

export function StaffBreaksProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const [breaks, setBreaks] = useState<StaffBreak[]>([]);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const knownRef = useRef<Map<string, string | null> | null>(null);
  const overdueNotifiedRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    const result = await fetchStaffBreaks(supabase);
    setSchemaMissing(result.schemaMissing);
    setBreaks(result.breaks);
    setLoading(false);
    setNow(Date.now());

    // Avisos: comparan con la carga anterior (sirve para realtime y para el sondeo).
    const previous = knownRef.current;
    const next = new Map<string, string | null>(
      result.breaks.map((b) => [b.id, b.endedAt])
    );
    if (previous) {
      for (const b of result.breaks) {
        const was = previous.get(b.id);
        if (was === undefined && isBreakActive(b)) {
          toast.info(`${b.userName} entró en receso`, {
            description: `Almuerzo de 1 hora · vuelve a las ${formatBreakClock(b.plannedEndAt)}`,
            duration: 12_000,
          });
        } else if (was === null && b.endedAt) {
          toast.success(`${b.userName} terminó su receso`, {
            description: `Volvió a las ${formatBreakClock(b.endedAt)}`,
            duration: 8_000,
          });
        }
      }
    }
    knownRef.current = next;
  }, [supabase]);

  const scheduleRefresh = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void refresh();
    }, 400);
  }, [refresh]);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => void refresh(), POLL_MS);
    const channel = supabase
      .channel(`staff-breaks-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "staff_breaks" },
        scheduleRefresh
      )
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [supabase, refresh, scheduleRefresh]);

  // Reloj para cuentas regresivas y aviso único de "receso excedido".
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    for (const b of breaks) {
      if (!isBreakActive(b)) continue;
      if (breakOverdueMinutes(b, now) < 1) continue;
      if (overdueNotifiedRef.current.has(b.id)) continue;
      overdueNotifiedRef.current.add(b.id);
      toast.warning(`${b.userName} excedió su receso`, {
        description: `Debía volver a las ${formatBreakClock(b.plannedEndAt)} y sigue en receso.`,
        duration: 15_000,
      });
    }
  }, [breaks, now]);

  const value = useMemo<StaffBreaksValue>(() => {
    const byUser = new Map<string, StaffBreak>();
    for (const b of breaks) {
      const current = byUser.get(b.userId);
      if (!current || (!isBreakActive(current) && isBreakActive(b))) {
        byUser.set(b.userId, b);
      }
    }
    return {
      breaks,
      active: breaks.filter(isBreakActive),
      byUser,
      schemaMissing,
      loading,
      now,
      refresh,
    };
  }, [breaks, schemaMissing, loading, now, refresh]);

  return (
    <StaffBreaksContext.Provider value={value}>
      {children}
    </StaffBreaksContext.Provider>
  );
}

export function useStaffBreaks() {
  const ctx = useContext(StaffBreaksContext);
  if (!ctx) {
    return {
      breaks: [],
      active: [],
      byUser: new Map<string, StaffBreak>(),
      schemaMissing: false,
      loading: false,
      now: 0,
      refresh: async () => {},
    } satisfies StaffBreaksValue;
  }
  return ctx;
}

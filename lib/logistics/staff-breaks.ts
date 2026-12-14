import type { SupabaseClient } from "@supabase/supabase-js";

export type StaffBreak = {
  id: string;
  userId: string;
  userName: string;
  userRole: string | null;
  breakDate: string;
  startedAt: string;
  plannedEndAt: string;
  endedAt: string | null;
  endReason: string | null;
  counts: boolean;
};

export type StaffBreakFetchResult = {
  breaks: StaffBreak[];
  schemaMissing: boolean;
};

/** Día calendario de Lima (YYYY-MM-DD), igual que `break_date` en la base. */
export function limaToday(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function isBreakActive(b: Pick<StaffBreak, "endedAt">) {
  return !b.endedAt;
}

/** Minutos que pasó del límite (0 si aún está a tiempo o ya terminó dentro de la hora). */
export function breakOverdueMinutes(b: StaffBreak, now = Date.now()) {
  const planned = new Date(b.plannedEndAt).getTime();
  const end = b.endedAt ? new Date(b.endedAt).getTime() : now;
  const diff = end - planned;
  return diff > 60_000 ? Math.floor(diff / 60_000) : 0;
}

/** Minutos que le quedan (solo si sigue activo y no se pasó). */
export function breakRemainingMinutes(b: StaffBreak, now = Date.now()) {
  if (b.endedAt) return 0;
  const left = new Date(b.plannedEndAt).getTime() - now;
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}

export function breakDurationMinutes(b: StaffBreak) {
  if (!b.endedAt) return null;
  return Math.max(
    0,
    Math.round(
      (new Date(b.endedAt).getTime() - new Date(b.startedAt).getTime()) / 60_000
    )
  );
}

export function formatBreakClock(iso: string) {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

type Row = {
  id: string;
  user_id: string;
  break_date: string;
  started_at: string;
  planned_end_at: string;
  ended_at: string | null;
  end_reason: string | null;
  counts: boolean | null;
};

export function mapBreakRow(
  row: Row,
  user?: { name?: string | null; role?: string | null }
): StaffBreak {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userName: user?.name?.trim() || "Personal",
    userRole: user?.role ?? null,
    breakDate: String(row.break_date),
    startedAt: row.started_at,
    plannedEndAt: row.planned_end_at,
    endedAt: row.ended_at,
    endReason: row.end_reason,
    counts: row.counts !== false,
  };
}

/** Descansos de hoy (Lima) + cualquiera que siga abierto de días anteriores. */
export async function fetchStaffBreaks(
  supabase: SupabaseClient
): Promise<StaffBreakFetchResult> {
  const columns =
    "id,user_id,break_date,started_at,planned_end_at,ended_at,end_reason,counts";
  const today = limaToday();
  const [todayRes, openRes] = await Promise.all([
    supabase
      .from("staff_breaks")
      .select(columns)
      .eq("break_date", today)
      .order("started_at", { ascending: false })
      .limit(500),
    supabase
      .from("staff_breaks")
      .select(columns)
      .is("ended_at", null)
      .lt("break_date", today)
      .limit(200),
  ]);

  const error = todayRes.error || openRes.error;
  if (error) {
    const missing =
      /staff_breaks|does not exist|schema cache|42P01|PGRST205/i.test(
        `${error.message} ${error.code ?? ""}`
      );
    return { breaks: [], schemaMissing: missing };
  }

  const rows = [...((todayRes.data || []) as Row[]), ...((openRes.data || []) as Row[])];
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
  const ids = [...new Set(unique.map((r) => r.user_id))];
  const users = new Map<string, { name: string | null; role: string | null }>();
  if (ids.length > 0) {
    const { data } = await supabase
      .from("users")
      .select("id,name,role")
      .in("id", ids);
    for (const u of (data || []) as Array<{
      id: string;
      name: string | null;
      role: string | null;
    }>) {
      users.set(String(u.id), { name: u.name, role: u.role });
    }
  }

  return {
    breaks: unique
      .map((row) => mapBreakRow(row, users.get(String(row.user_id))))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    schemaMissing: false,
  };
}

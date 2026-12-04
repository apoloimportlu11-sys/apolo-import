export const LOGISTICS_THEME_KEY = "apolo-logistica-theme";
export const LOGISTICS_THEME_EVENT = "apolo-logistica-theme";

export type LogisticsThemeChoice = "light" | "dark" | "system";
export type LogisticsResolvedTheme = "light" | "dark";

export function readLogisticsThemeChoice(): LogisticsThemeChoice {
  if (typeof window === "undefined") return "light";
  try {
    const stored = localStorage.getItem(LOGISTICS_THEME_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // almacenamiento bloqueado
  }
  return "light";
}

export function resolveLogisticsTheme(
  choice: LogisticsThemeChoice
): LogisticsResolvedTheme {
  if (choice === "dark") return "dark";
  if (choice === "light") return "light";
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyLogisticsTheme(choice: LogisticsThemeChoice) {
  if (typeof document === "undefined") return;
  const resolved = resolveLogisticsTheme(choice);
  const root = document.documentElement;
  root.classList.remove(
    "logistica-tone-light",
    "logistica-tone-dark",
    "admin-tone-light",
    "admin-tone-dark",
    "dark",
    "light"
  );
  if (resolved === "dark") {
    root.classList.add("logistica-tone-dark", "dark");
  } else {
    root.classList.add("logistica-tone-light", "light");
  }
  root.setAttribute("data-logistica-theme", choice);
  root.style.colorScheme = resolved;
}

export function writeLogisticsTheme(choice: LogisticsThemeChoice) {
  try {
    localStorage.setItem(LOGISTICS_THEME_KEY, choice);
  } catch {
    // se aplica igual en esta pestaña
  }
  applyLogisticsTheme(choice);
  window.dispatchEvent(
    new CustomEvent(LOGISTICS_THEME_EVENT, { detail: choice })
  );
}

export function releaseLogisticsTheme() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("logistica-tone-light", "logistica-tone-dark", "dark", "light");
  root.removeAttribute("data-logistica-theme");
  root.style.colorScheme = "";
}

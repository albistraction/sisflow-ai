import { MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useTheme } from "next-themes";

const ORDER = ["system", "light", "dark"] as const;
const LABEL = { system: "Tema do sistema", light: "Tema claro", dark: "Tema escuro" };
const ICON = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };

/** Cycles system → light → dark; the choice is kept in this browser. */
export function ThemeToggle({ collapsed = false }: { collapsed?: boolean }) {
  const { theme = "system", setTheme } = useTheme();
  const current = (ORDER as readonly string[]).includes(theme) ? (theme as (typeof ORDER)[number]) : "system";
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
  const Icon = ICON[current];
  return (
    <button type="button" onClick={() => setTheme(next)} title={`${LABEL[current]}. Clique para: ${LABEL[next].toLowerCase()}`}
      className={`flex h-8 items-center gap-2 rounded-md text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${collapsed ? "w-8 justify-center" : "w-full px-2"}`}>
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{LABEL[current]}</span>}
    </button>
  );
}

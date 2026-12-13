import { useState, type ReactNode } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";

/** A field that reads as plain text and only shows its box on hover or focus, as in Azure Boards. */
export const QUIET = "h-7 w-full min-w-0 rounded-sm border border-transparent bg-transparent px-1.5 text-[13px] shadow-none outline-none transition-colors hover:border-border focus:border-primary focus-visible:ring-0 disabled:opacity-60";
export const QUIET_SELECT = `${QUIET} justify-start gap-1.5 focus:ring-0 [&>span]:flex [&>span]:min-w-0 [&>span]:items-center [&>span]:gap-1.5 [&>span]:truncate [&>svg:last-child]:ml-auto [&>svg:last-child]:shrink-0 [&>svg:last-child]:opacity-0 hover:[&>svg:last-child]:opacity-60`;

/** Collapsible group of the side column; remembers whether the person left it open. */
export function Group({ id, title, count, defaultOpen = true, children }: { id: string; title: string; count?: number; defaultOpen?: boolean; children: ReactNode }) {
  const key = `sf.wi.group.${id}`;
  const [open, setOpen] = useState(() => {
    try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === "1"; } catch { return defaultOpen; }
  });
  const toggle = () => { const next = !open; setOpen(next); try { localStorage.setItem(key, next ? "1" : "0"); } catch { /* private mode */ } };
  return (
    <section>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-1 rounded-sm py-1 text-left text-[13px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        <CaretRightIcon className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        {title}
        {count != null && <span className="font-normal text-muted-foreground">{count}</span>}
      </button>
      {open && <div className="mt-1 space-y-0.5">{children}</div>}
    </section>
  );
}

export function Field({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[136px_minmax(0,1fr)] items-center gap-1 text-[13px]">
      <span className="truncate pl-[18px] text-muted-foreground" title={title ?? label}>{label}</span>
      {children}
    </label>
  );
}

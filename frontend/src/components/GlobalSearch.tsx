import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleNotchIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function GlobalSearch() {
  const [open, setOpen] = useState(false); const [query, setQuery] = useState(""); const navigate = useNavigate();
  useEffect(() => { const handler = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen(true); } }; window.addEventListener("keydown", handler); return () => window.removeEventListener("keydown", handler); }, []);
  const { data = [], isFetching } = useQuery({ queryKey: ["global-search", query], queryFn: () => api.search(query), enabled: query.trim().length >= 2, staleTime: 10_000 });
  const choose = (id: string) => { setOpen(false); setQuery(""); navigate(`/app/tickets/${id}`); };
  return <><button onClick={() => setOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-md border bg-card text-muted-foreground hover:bg-secondary md:w-64 md:justify-start md:gap-2 md:px-3" aria-label="Buscar work items"><MagnifyingGlassIcon className="h-4 w-4" /><span className="hidden text-xs md:inline">Buscar em todo o workspace</span><kbd className="ml-auto hidden rounded border bg-secondary px-1.5 py-0.5 text-[10px] font-medium md:inline">Ctrl K</kbd></button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"><DialogTitle className="sr-only">Buscar work items</DialogTitle><div className="relative border-b"><MagnifyingGlassIcon className="absolute left-4 top-4 h-4 w-4 text-muted-foreground" /><Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Título, descrição ou SF-123…" className="h-12 border-0 pl-11 shadow-none focus-visible:ring-0" />{isFetching && <CircleNotchIcon className="absolute right-4 top-4 h-4 w-4 animate-spin" />}</div><div className="max-h-[420px] overflow-y-auto p-2">{data.map((item) => <button key={item.id} onClick={() => choose(item.id)} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-secondary focus-visible:bg-secondary"><span className="w-16 font-mono text-xs text-muted-foreground">SF-{item.code}</span><span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>{item.status && <span className="text-xs" style={{color:item.statusColor}}>{item.status}</span>}</button>)}{query.length >= 2 && !isFetching && data.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum work item encontrado.</p>}{query.length < 2 && <p className="p-8 text-center text-sm text-muted-foreground">Digite pelo menos dois caracteres para buscar.</p>}</div></DialogContent></Dialog></>;
}

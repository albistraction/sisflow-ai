import { useEffect, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpenIcon, CircleNotchIcon, FileTextIcon } from "@phosphor-icons/react";
import { api } from "@/lib/api";
import { KbMarkdownView } from "@/components/kb/KbMarkdownView";
import { Logo } from "@/components/Logo";

const FOLDER_NAMES: Record<string, string> = {
  "": "Visão geral", modules: "Módulos", flows: "Fluxos", decisions: "Decisões", database: "Banco de dados",
};

/** Public documentation of a project, without login: /p/<slug>/<path of the document>. */
export default function PublicKb() {
  const { slug = "", "*": rest = "" } = useParams();
  const navigate = useNavigate();
  const space = useQuery({ queryKey: ["kb-public", slug], queryFn: () => api.kbPublicSpace(slug), retry: false });
  const docs = useMemo(() => space.data?.documents ?? [], [space.data]);
  const path = rest || (docs.find((d) => d.path === "README.md") ?? docs[0])?.path || "";
  const doc = useQuery({ queryKey: ["kb-public", slug, path], queryFn: () => api.kbPublicDocument(slug, path), enabled: !!path, retry: false });

  useEffect(() => {
    if (space.data) document.title = `${doc.data?.title ? `${doc.data.title} · ` : ""}${space.data.title}`;
  }, [space.data, doc.data?.title]);

  const groups = useMemo(() => {
    const map = new Map<string, typeof docs>();
    for (const d of docs) {
      const folder = d.path.includes("/") ? d.path.split("/")[0] : "";
      if (!map.has(folder)) map.set(folder, []);
      map.get(folder)!.push(d);
    }
    return [...map.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
  }, [docs]);

  if (space.isLoading) return <div className="grid min-h-screen place-items-center"><CircleNotchIcon className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (space.isError || !space.data) return <div className="grid min-h-screen place-items-center p-6 text-center">
    <div><BookOpenIcon className="mx-auto h-10 w-10 text-muted-foreground/50" /><h1 className="mt-3 text-lg font-semibold">Documentação não encontrada</h1>
      <p className="mt-1 text-sm text-muted-foreground">O endereço não existe ou a documentação não é pública.</p></div>
  </div>;

  const go = (p: string) => navigate(`/p/${slug}/${p}`);
  return <div className="min-h-screen bg-background">
    <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
        <span className="font-semibold">{space.data.title}</span>
        {space.data.title !== space.data.projectName && <span className="text-sm text-muted-foreground">{space.data.projectName}</span>}
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 md:grid-cols-[260px_minmax(0,1fr)]">
      <nav className="h-fit space-y-4 md:sticky md:top-20">
        {groups.map(([folder, items]) => <div key={folder}>
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{FOLDER_NAMES[folder] ?? folder}</p>
          {items.map((d) => <button key={d.path} onClick={() => go(d.path)}
            className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${d.path === path ? "bg-accent text-accent-foreground" : "hover:bg-secondary"}`}>
            <FileTextIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{d.title}</span>
          </button>)}
        </div>)}
        {!docs.length && <p className="px-2 text-sm text-muted-foreground">Nenhum documento publicado ainda.</p>}
      </nav>
      <main className="min-w-0">
        {!docs.length ? <div className="rounded-lg border p-6 text-sm text-muted-foreground"><p className="font-medium text-foreground">A página está no ar, mas ainda não tem documentos publicados.</p><p className="mt-1">Quem administra o projeto escolhe o que entra em Base de conhecimento → Publicação: todos os documentos, ou só os marcados com <code>visibility: public</code>.</p></div>
        : doc.isLoading ? <CircleNotchIcon className="h-5 w-5 animate-spin text-muted-foreground" />
          : doc.isError ? <p className="text-sm text-muted-foreground">Documento não encontrado.</p>
          : doc.data && <article>
            <KbMarkdownView content={doc.data.body} path={doc.data.path} onNavigate={go} />
            <p className="mt-10 border-t pt-4 text-xs text-muted-foreground">Atualizado em {new Date(doc.data.updatedAt).toLocaleString("pt-BR")}</p>
          </article>}
      </main>
    </div>
    <footer className="border-t py-4 text-center text-xs text-muted-foreground">
      <Link to="/" className="inline-flex items-center gap-1.5 hover:text-foreground">Publicado com <Logo height={16} /></Link>
    </footer>
  </div>;
}

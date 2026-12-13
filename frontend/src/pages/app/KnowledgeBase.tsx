import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, KnowledgeBaseArticle } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BookOpenIcon, CircleNotchIcon, MagnifyingGlassIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProjectKnowledgeBase } from "@/components/kb/ProjectKnowledgeBase";

export default function KnowledgeBase() {
  return (
    <div className="sf-page animate-fade-in">
      <div className="sf-page-header"><div>
        <p className="sf-eyebrow">Documentação viva</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Base de conhecimento</h1>
        <p className="mt-1 text-sm text-muted-foreground">Negócio e técnica de cada projeto, do repositório para cá e daqui para o repositório.</p>
      </div></div>
      <Tabs defaultValue="projects">
        <TabsList><TabsTrigger value="projects">Projetos</TabsTrigger><TabsTrigger value="articles">Artigos</TabsTrigger></TabsList>
        <TabsContent value="projects" className="mt-4"><ProjectKnowledgeBase /></TabsContent>
        <TabsContent value="articles" className="mt-4"><Articles /></TabsContent>
      </Tabs>
    </div>
  );
}

function Articles() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState("");

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newIsPublished, setNewIsPublished] = useState(false);

  // Edit dialog state
  const [editOpen, setEditOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<KnowledgeBaseArticle | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editIsPublished, setEditIsPublished] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["articles", searchQuery],
    queryFn: () => api.listArticles(searchQuery || undefined),
  });

  const createMutation = useMutation({
    mutationFn: api.createArticle,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["articles"] });
      toast({ title: "Artigo criado!" });
      setCreateOpen(false);
      setNewTitle(""); setNewContent(""); setNewIsPublished(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { title: string; content: string; isPublished: boolean } }) =>
      api.updateArticle(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["articles"] });
      toast({ title: "Artigo atualizado!" });
      setEditOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro ao atualizar", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteArticle,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["articles"] });
      toast({ title: "Artigo removido!" });
    },
    onError: (e: Error) => toast({ title: "Erro ao remover", description: e.message, variant: "destructive" }),
  });

  const handleEdit = (article: KnowledgeBaseArticle) => {
    setEditingArticle(article);
    setEditTitle(article.title);
    setEditContent(article.content);
    setEditIsPublished(article.isPublished);
    setEditOpen(true);
  };

  const handleUpdate = () => {
    if (!editingArticle) return;
    updateMutation.mutate({ id: editingArticle.id, data: { title: editTitle, content: editContent, isPublished: editIsPublished } });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <p className="text-sm text-muted-foreground">Artigos avulsos, ligados a tickets do suporte.</p>
        <Button className="gap-2" onClick={() => setCreateOpen(true)}>
          <PlusIcon className="h-4 w-4" /> Novo Artigo
        </Button>
      </div>

      <div className="relative">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Buscar artigos..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Título</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Criado em</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[100px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
                </TableCell>
              </TableRow>
            )}
            {data?.map((article) => (
              <TableRow key={article.id} className="border-border/40 hover:bg-secondary/30">
                <TableCell className="font-medium">{article.title}</TableCell>
                <TableCell>
                  {article.isPublished ? (
                    <Badge variant="default">Publicado</Badge>
                  ) : (
                    <Badge variant="secondary">Rascunho</Badge>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {article.createdAt ? new Date(article.createdAt).toLocaleDateString("pt-BR") : "—"}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(article)}>
                      <PencilSimpleIcon className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => deleteMutation.mutate(article.id)}
                      disabled={deleteMutation.isPending}
                    >
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <BookOpenIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhum artigo encontrado.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="border-border/60">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">Novo Artigo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Título</Label>
              <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Título do artigo" />
            </div>
            <div className="space-y-1.5">
              <Label>Conteúdo</Label>
              <MarkdownEditor
                value={newContent}
                onChange={setNewContent}
                placeholder="Escreva o conteúdo em Markdown..."
                rows={10}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="new-published"
                checked={newIsPublished}
                onCheckedChange={(v) => setNewIsPublished(!!v)}
              />
              <Label htmlFor="new-published">Publicar artigo</Label>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => createMutation.mutate({ title: newTitle, content: newContent, isPublished: newIsPublished })}
              disabled={!newTitle || !newContent || createMutation.isPending}
            >
              {createMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="border-border/60">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">Editar Artigo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Título</Label>
              <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Título do artigo" />
            </div>
            <div className="space-y-1.5">
              <Label>Conteúdo</Label>
              <MarkdownEditor
                value={editContent}
                onChange={setEditContent}
                placeholder="Escreva o conteúdo em Markdown..."
                rows={10}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="edit-published"
                checked={editIsPublished}
                onCheckedChange={(v) => setEditIsPublished(!!v)}
              />
              <Label htmlFor="edit-published">Publicar artigo</Label>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleUpdate} disabled={!editTitle || !editContent || updateMutation.isPending}>
              {updateMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

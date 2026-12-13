import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, Project, ProjectStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CircleNotchIcon, FolderSimpleIcon, GithubLogoIcon, PlusIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";

interface PForm {
  name: string;
  description: string;
  systemId: string;
  githubRepository: string;
  githubOwner: string;
  pullRequestStatusId: string;
  status: ProjectStatus;
  projectKey: string;
  color: string;
  icon: string;
  defaultTeamId: string;
  supportEnabled: boolean;
  deliveryEnabled: boolean;
}

const empty: PForm = {
  name: "",
  description: "",
  systemId: "",
  githubRepository: "",
  githubOwner: "",
  pullRequestStatusId: "",
  status: "active",
  projectKey: "",
  color: "#2563EB",
  icon: "folder-git-2",
  defaultTeamId: "",
  supportEnabled: true,
  deliveryEnabled: true,
};

function fromProject(p: Project): PForm {
  return {
    name: p.name,
    description: p.description ?? "",
    systemId: p.system.id,
    githubRepository: p.githubRepository ?? "",
    githubOwner: p.githubOwner ?? "",
    pullRequestStatusId: p.pullRequestStatus?.id ?? "",
    status: p.status,
    projectKey: p.projectKey,
    color: p.color,
    icon: p.icon,
    defaultTeamId: p.defaultTeam?.id ?? "",
    supportEnabled: p.supportEnabled,
    deliveryEnabled: p.deliveryEnabled,
  };
}

type Mode = "view" | "edit" | "new";

export default function Projects() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>("new");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Project | null>(null);
  const [form, setForm] = useState<PForm>(empty);

  const { data, isLoading } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const { data: systems } = useQuery({ queryKey: ["systems"], queryFn: api.listSystems });
  const { data: statuses } = useQuery({ queryKey: ["ticket-statuses"], queryFn: api.listTicketStatuses });
  const { data: teams } = useQuery({ queryKey: ["teams"], queryFn: api.listTeams });

  const canSubmit = (f: PForm) => f.name.trim() !== "" && f.systemId !== "";

  const createMutation = useMutation({
    mutationFn: (f: PForm) =>
      api.createProject({
        name: f.name,
        description: f.description || undefined,
        systemId: f.systemId,
        githubRepository: f.githubRepository || undefined,
        githubOwner: f.githubOwner || undefined,
        pullRequestStatusId: f.pullRequestStatusId || undefined,
        projectKey: f.projectKey || undefined,
        color: f.color,
        icon: f.icon,
        defaultTeamId: f.defaultTeamId || undefined,
        supportEnabled: f.supportEnabled,
        deliveryEnabled: f.deliveryEnabled,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast({ title: "Projeto criado!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, f }: { id: string; f: PForm }) =>
      api.updateProject(id, {
        name: f.name,
        description: f.description || undefined,
        githubRepository: f.githubRepository || undefined,
        githubOwner: f.githubOwner || undefined,
        pullRequestStatusId: f.pullRequestStatusId || undefined,
        status: f.status,
        projectKey: f.projectKey,
        color: f.color,
        icon: f.icon,
        defaultTeamId: f.defaultTeamId || undefined,
        supportEnabled: f.supportEnabled,
        deliveryEnabled: f.deliveryEnabled,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast({ title: "Projeto atualizado!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProject(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast({ title: "Projeto removido!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  function openNew() {
    setMode("new");
    setForm(empty);
    setSelected(null);
    setOpen(true);
  }

  function openView(p: Project) {
    setMode("view");
    setForm(fromProject(p));
    setSelected(p);
    setOpen(true);
  }

  function startEdit() {
    setMode("edit");
  }

  function handleSave() {
    if (mode === "edit" && selected) updateMutation.mutate({ id: selected.id, f: form });
    else createMutation.mutate(form);
  }

  const setField = (key: keyof PForm, val: string) => setForm((p) => ({ ...p, [key]: val }));
  const isPending = createMutation.isPending || updateMutation.isPending;
  const dialogTitle = mode === "new" ? "Novo Projeto" : mode === "edit" ? "Editar Projeto" : selected?.name || "Projeto";

  const statusLabel: Record<ProjectStatus, string> = {
    active: "Ativo",
    inactive: "Inativo",
    archived: "Arquivado",
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Gestão de projetos</p>
          <h1 className="text-4xl font-bold font-serif-display">Projetos</h1>
        </div>
        <Button className="gap-2" onClick={openNew}>
          <PlusIcon className="h-4 w-4" /> Novo Projeto
        </Button>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Nome</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Sistema</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">GitHub</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status PR</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" />
                  Carregando...
                </TableCell>
              </TableRow>
            )}
            {data?.map((p) => (
              <TableRow key={p.id} className="border-border/40 hover:bg-secondary/30 cursor-pointer" onClick={() => openView(p)}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell className="text-muted-foreground">{p.system.name}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {p.githubOwner && p.githubRepository ? (
                    <div className="flex items-center gap-1.5">
                      <GithubLogoIcon className="h-3.5 w-3.5" />
                      <span className="font-mono">{p.githubOwner}/{p.githubRepository}</span>
                    </div>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  {p.pullRequestStatus ? (
                    <Badge variant="outline" style={{ backgroundColor: `${p.pullRequestStatus.color}15`, borderColor: `${p.pullRequestStatus.color}40`, color: p.pullRequestStatus.color }}>
                      {p.pullRequestStatus.name}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground text-sm">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      p.status === "active"
                        ? "bg-success/10 text-success border-success/30"
                        : p.status === "archived"
                        ? "bg-muted text-muted-foreground"
                        : "bg-warning/10 text-warning border-warning/30"
                    }
                  >
                    {statusLabel[p.status]}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <FolderSimpleIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhum projeto cadastrado.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border/60 max-w-2xl" aria-describedby="project-dialog-description">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">{dialogTitle}</DialogTitle>
            <p id="project-dialog-description" className="sr-only">
              Formulário para {mode === "new" ? "criar novo" : mode === "edit" ? "editar" : "visualizar"} projeto
            </p>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="Nome do projeto"
                readOnly={mode === "view"}
                className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5"><Label>Chave</Label><Input maxLength={12} value={form.projectKey} onChange={(e)=>setField("projectKey",e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))} placeholder="PLATFORM" readOnly={mode==="view"}/></div>
              <div className="space-y-1.5"><Label>Cor</Label><Input type="color" value={form.color} onChange={(e)=>setField("color",e.target.value)} disabled={mode==="view"}/></div>
              <div className="space-y-1.5"><Label>Ícone</Label><Input value={form.icon} onChange={(e)=>setField("icon",e.target.value)} placeholder="folder-git-2" readOnly={mode==="view"}/></div>
            </div>

            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="Descrição do projeto"
                readOnly={mode === "view"}
                className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Sistema *</Label>
              <Select value={form.systemId} onValueChange={(v) => setField("systemId", v)} disabled={mode === "view"}>
                <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                  <SelectValue placeholder="Selecione o sistema" />
                </SelectTrigger>
                <SelectContent>
                  {systems?.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Time principal</Label>
              <Select value={form.defaultTeamId || "none"} onValueChange={(v)=>setField("defaultTeamId",v==="none"?"":v)} disabled={mode==="view"}><SelectTrigger><SelectValue placeholder="Sem time principal"/></SelectTrigger><SelectContent><SelectItem value="none">Sem time principal</SelectItem>{teams?.map(t=><SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-lg border p-3"><span><b className="block text-sm">Central de suporte</b><span className="text-xs text-muted-foreground">Aceita solicitações e aplica SLA</span></span><Switch checked={form.supportEnabled} onCheckedChange={(v)=>setForm(p=>({...p,supportEnabled:v}))} disabled={mode==="view"}/></label>
              <label className="flex items-center justify-between rounded-lg border p-3"><span><b className="block text-sm">Delivery</b><span className="text-xs text-muted-foreground">Pipelines, ambientes e deploys</span></span><Switch checked={form.deliveryEnabled} onCheckedChange={(v)=>setForm(p=>({...p,deliveryEnabled:v}))} disabled={mode==="view"}/></label>
            </div>

            <div className="border-t border-border/60 pt-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <GithubLogoIcon className="h-4 w-4" />
                <span>Integração GitHub</span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Owner</Label>
                  <Input
                    value={form.githubOwner}
                    onChange={(e) => setField("githubOwner", e.target.value)}
                    placeholder="empresa-xyz"
                    readOnly={mode === "view"}
                    className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Repository</Label>
                  <Input
                    value={form.githubRepository}
                    onChange={(e) => setField("githubRepository", e.target.value)}
                    placeholder="sistema-vendas"
                    readOnly={mode === "view"}
                    className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Status ao receber PR</Label>
                <Select value={form.pullRequestStatusId || "none"} onValueChange={(v) => setField("pullRequestStatusId", v === "none" ? "" : v)} disabled={mode === "view"}>
                  <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                    <SelectValue placeholder="Selecione o status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {statuses?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                          {s.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Status que será aplicado aos tickets quando um PR for aberto</p>
              </div>
            </div>

            {mode !== "new" && (
              <div className="space-y-1.5">
                <Label>Status do Projeto</Label>
                <Select value={form.status} onValueChange={(v) => setField("status", v as ProjectStatus)} disabled={mode === "view"}>
                  <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="inactive">Inativo</SelectItem>
                    <SelectItem value="archived">Arquivado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 flex-wrap">
            {mode === "view" && (
              <>
                <Button variant="outline" onClick={startEdit}>
                  Editar
                </Button>
                <Button variant="destructive" onClick={() => selected && deleteMutation.mutate(selected.id)} disabled={deleteMutation.isPending}>
                  {deleteMutation.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin mr-2" /> : null}
                  Excluir
                </Button>
              </>
            )}
            {(mode === "edit" || mode === "new") && (
              <>
                <Button variant="outline" onClick={() => (mode === "edit" ? setMode("view") : setOpen(false))}>
                  Cancelar
                </Button>
                <Button onClick={handleSave} disabled={!canSubmit(form) || isPending}>
                  {isPending ? (
                    <>
                      <CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar"
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

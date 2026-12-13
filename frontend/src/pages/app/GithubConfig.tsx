import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, GithubConfiguration } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckIcon, CircleNotchIcon, CopyIcon, EyeIcon, EyeSlashIcon, GithubLogoIcon, PlusIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";

interface GForm {
  projectId: string;
  webhookSecret: string;
  enabled: boolean;
}

const empty: GForm = {
  projectId: "",
  webhookSecret: "",
  enabled: true,
};

function fromConfig(g: GithubConfiguration): GForm {
  return {
    projectId: g.project.id,
    webhookSecret: g.webhookSecret ?? "",
    enabled: g.enabled,
  };
}

type Mode = "view" | "edit" | "new";

export default function GithubConfig() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>("new");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<GithubConfiguration | null>(null);
  const [form, setForm] = useState<GForm>(empty);
  const [copied, setCopied] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);

  const { data, isLoading } = useQuery({ queryKey: ["github-configurations"], queryFn: api.listGithubConfigurations });
  const { data: projects } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });

  const canSubmit = (f: GForm) => f.projectId !== "";

  const createMutation = useMutation({
    mutationFn: (f: GForm) =>
      api.createGithubConfiguration({
        projectId: f.projectId,
        webhookSecret: f.webhookSecret || undefined,
        enabled: f.enabled,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["github-configurations"] });
      toast({ title: "Configuração criada!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, f }: { id: string; f: GForm }) =>
      api.updateGithubConfiguration(id, {
        webhookSecret: f.webhookSecret || undefined,
        enabled: f.enabled,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["github-configurations"] });
      toast({ title: "Configuração atualizada!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteGithubConfiguration(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["github-configurations"] });
      toast({ title: "Configuração removida!" });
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

  function openView(g: GithubConfiguration) {
    setMode("view");
    setForm(fromConfig(g));
    setSelected(g);
    setOpen(true);
  }

  function startEdit() {
    setMode("edit");
  }

  function handleSave() {
    if (mode === "edit" && selected) updateMutation.mutate({ id: selected.id, f: form });
    else createMutation.mutate(form);
  }

  function generateSecret() {
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setField("webhookSecret", secret);
  }

  async function copyWebhookUrl() {
    const baseUrl = import.meta.env.VITE_API_BASE_URL || "https://api.lucasmoreira.cc";
    const url = `${baseUrl}/github/webhook`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    toast({ title: "URL copiada!" });
    setTimeout(() => setCopied(false), 2000);
  }

  async function copySecret() {
    if (!form.webhookSecret) return;
    await navigator.clipboard.writeText(form.webhookSecret);
    setSecretCopied(true);
    toast({ title: "Secret copiado!" });
    setTimeout(() => setSecretCopied(false), 2000);
  }

  const setField = (key: keyof GForm, val: string | boolean) => setForm((p) => ({ ...p, [key]: val }));
  const isPending = createMutation.isPending || updateMutation.isPending;
  const dialogTitle = mode === "new" ? "Nova Configuração GitHub" : mode === "edit" ? "Editar Configuração" : "Configuração GitHub";

  const baseUrl = import.meta.env.VITE_API_BASE_URL || "https://api.lucasmoreira.cc";
  const webhookUrl = `${baseUrl}/github/webhook`;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Integração com GitHub</p>
          <h1 className="text-4xl font-bold font-serif-display">Configurações GitHub</h1>
        </div>
        <Button className="gap-2" onClick={openNew}>
          <PlusIcon className="h-4 w-4" /> Nova Configuração
        </Button>
      </div>

      <Card className="border-border/60 bg-card/50 p-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <GithubLogoIcon className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-medium mb-1">Webhook URL</h3>
            <p className="text-sm text-muted-foreground mb-2">Configure esta URL no seu repositório GitHub</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 bg-secondary/50 rounded border border-border/40 text-sm font-mono overflow-x-auto">{webhookUrl}</code>
              <Button variant="outline" size="sm" onClick={copyWebhookUrl} className="gap-2 shrink-0">
                {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar"}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Projeto</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Repositório</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Webhook Secret</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" />
                  Carregando...
                </TableCell>
              </TableRow>
            )}
            {data?.map((g) => (
              <TableRow key={g.id} className="border-border/40 hover:bg-secondary/30 cursor-pointer" onClick={() => openView(g)}>
                <TableCell className="font-medium">{g.project.name}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {g.project.githubOwner && g.project.githubRepository ? (
                    <span className="font-mono">
                      {g.project.githubOwner}/{g.project.githubRepository}
                    </span>
                  ) : (
                    <span className="text-muted-foreground/60">Não configurado</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm font-mono">{g.webhookSecret ? "••••••••" : "—"}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={g.enabled ? "bg-success/10 text-success border-success/30" : "bg-muted text-muted-foreground"}>
                    {g.enabled ? "Ativo" : "Inativo"}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <GithubLogoIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhuma configuração cadastrada.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border/60 max-w-2xl" aria-describedby="github-dialog-description">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">{dialogTitle}</DialogTitle>
            <p id="github-dialog-description" className="sr-only">
              Formulário para {mode === "new" ? "criar nova" : mode === "edit" ? "editar" : "visualizar"} configuração GitHub
            </p>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Projeto *</Label>
              <Select value={form.projectId} onValueChange={(v) => setField("projectId", v)} disabled={mode !== "new"}>
                <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                  <SelectValue placeholder="Selecione o projeto" />
                </SelectTrigger>
                <SelectContent>
                  {projects?.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {mode === "new" && <p className="text-xs text-muted-foreground">Cada projeto pode ter apenas uma configuração</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Webhook Secret</Label>
              <div className="flex gap-2">
                <Input
                  value={form.webhookSecret}
                  onChange={(e) => setField("webhookSecret", e.target.value)}
                  placeholder="Deixe vazio ou gere um secret"
                  readOnly={mode === "view"}
                  className={mode === "view" ? "bg-muted/30 cursor-default font-mono" : "font-mono"}
                  type={showSecret ? "text" : "password"}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setShowSecret((v) => !v)}
                  disabled={!form.webhookSecret}
                  title={showSecret ? "Ocultar" : "Mostrar"}
                >
                  {showSecret ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={copySecret}
                  disabled={!form.webhookSecret}
                  title="Copiar"
                >
                  {secretCopied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                </Button>
                {mode !== "view" && (
                  <Button type="button" variant="outline" onClick={generateSecret}>
                    Gerar
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">Secret para validar requisições do GitHub (opcional mas recomendado)</p>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/40 bg-secondary/20 px-4 py-3">
              <div className="space-y-0.5">
                <Label>Habilitado</Label>
                <p className="text-xs text-muted-foreground">Ativar ou desativar a integração</p>
              </div>
              <Switch checked={form.enabled} onCheckedChange={(v) => setField("enabled", v)} disabled={mode === "view"} />
            </div>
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

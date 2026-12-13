import { useRef, useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, Customer, CustomerAccess, AccessType, uploadFile, System, SystemStatus, UserProfile, Role } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BuildingsIcon, CircleNotchIcon, DotsThreeIcon, GlobeIcon, HardDrivesIcon, KeyIcon, LockIcon, PencilSimpleIcon, PlusIcon, TrashIcon, TreeStructureIcon, UploadSimpleIcon, UserIcon, UsersIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { Textarea } from "@/components/ui/textarea";

function validateCnpj(value: string): boolean {
  const cnpj = value.replace(/[.\-/]/g, "");
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1+$/.test(cnpj)) return false;
  const calc = (weights: number[]) => weights.reduce((sum, w, i) => sum + parseInt(cnpj[i]) * w, 0);
  const mod = (n: number) => { const r = n % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = mod(calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  if (d1 !== parseInt(cnpj[12])) return false;
  const d2 = mod(calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  return d2 === parseInt(cnpj[13]);
}

function formatCnpj(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

const BR_STATES = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

interface CForm {
  name: string; tradeName: string; document: string;
  email: string; phone: string; address: string; city: string; state: string;
  logoUrl?: string; notes?: string;
}

const empty: CForm = { name: "", tradeName: "", document: "", email: "", phone: "", address: "", city: "", state: "", logoUrl: "", notes: "" };

function fromCustomer(c: Customer): CForm {
  return { name: c.name ?? "", tradeName: c.tradeName ?? "", document: c.document ?? "", email: c.email ?? "", phone: c.phone ?? "", address: c.address ?? "", city: c.city ?? "", state: c.state ?? "", logoUrl: c.logoUrl ?? "", notes: c.notes ?? "" };
}

function CustomerForm({ values, onChange, readOnly }: { values: CForm; onChange?: (f: keyof CForm, v: string) => void; readOnly?: boolean }) {
  const cnpjValid = values.document === "" || validateCnpj(values.document);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !onChange) return;
    setUploading(true);
    try {
      const url = await uploadFile(file, "avatars");
      onChange("logoUrl", url);
    } catch (err: any) {
      toast({ title: "Erro no upload", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  const field = (label: string, key: keyof CForm, props?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input
        value={values[key] as string ?? ""}
        onChange={(e) => onChange?.(key, e.target.value)}
        readOnly={readOnly}
        className={readOnly ? "bg-muted/30 cursor-default" : ""}
        {...props}
      />
    </div>
  );

  return (
    <div className="space-y-4 pt-2">
      {/* Logo */}
      <div className="flex items-center gap-4">
        <div className="h-16 w-16 rounded-lg border border-border/60 bg-secondary/30 flex items-center justify-center overflow-hidden shrink-0">
          {values.logoUrl ? (
            <img src={values.logoUrl} alt="Logo" className="h-full w-full object-cover" />
          ) : (
            <BuildingsIcon className="h-7 w-7 text-muted-foreground/40" />
          )}
        </div>
        {!readOnly && (
          <div>
            <Button type="button" variant="outline" size="sm" className="gap-2" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : <UploadSimpleIcon className="h-4 w-4" />}
              {uploading ? "Enviando..." : "Logo"}
            </Button>
            <p className="text-xs text-muted-foreground mt-1">PNG, JPG até 2MB</p>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">{field("Razão Social *", "name", { placeholder: "Empresa Ltda." })}</div>
        <div className="col-span-2">{field("Nome Fantasia", "tradeName", { placeholder: "Nome comercial" })}</div>
        <div className="col-span-2 space-y-1.5">
          <Label>CNPJ *</Label>
          <Input
            value={values.document}
            onChange={(e) => onChange?.("document", formatCnpj(e.target.value))}
            placeholder="00.000.000/0000-00"
            readOnly={readOnly}
            className={[!cnpjValid ? "border-destructive" : "", readOnly ? "bg-muted/30 cursor-default" : ""].join(" ")}
          />
          {!cnpjValid && <p className="text-xs text-destructive">CNPJ inválido</p>}
        </div>
        <div>{field("E-mail", "email", { type: "email", placeholder: "contato@empresa.com" })}</div>
        <div>{field("Telefone", "phone", { placeholder: "(00) 00000-0000" })}</div>
        <div className="col-span-2">{field("Endereço", "address", { placeholder: "Rua, número, bairro" })}</div>
        <div>{field("Cidade", "city", { placeholder: "São Paulo" })}</div>
        <div className="space-y-1.5">
          <Label>Estado</Label>
          <select
            value={values.state}
            onChange={(e) => onChange?.("state", e.target.value)}
            disabled={readOnly}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
          >
            <option value="">Selecione</option>
            {BR_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Observações</Label>
        <MarkdownEditor
          value={values.notes ?? ""}
          onChange={(v) => onChange?.("notes", v)}
          readOnly={readOnly}
          placeholder="Observações sobre o cliente (suporta Markdown)..."
          rows={5}
        />
      </div>
    </div>
  );
}

type Mode = "view" | "edit" | "new";

const accessTypeLabel: Record<AccessType, string> = {
  vpn: "VPN", link: "Link", ip: "IP", credential: "Credencial", other: "Outro"
};

const accessTypeIcon: Record<AccessType, React.ReactNode> = {
  vpn: <KeyIcon className="h-3.5 w-3.5" />,
  link: <GlobeIcon className="h-3.5 w-3.5" />,
  ip: <TreeStructureIcon className="h-3.5 w-3.5" />,
  credential: <LockIcon className="h-3.5 w-3.5" />,
  other: <DotsThreeIcon className="h-3.5 w-3.5" />,
};

export default function Customers() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>("new");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [form, setForm] = useState<CForm>(empty);

  // Access form state
  const [accessLabel, setAccessLabel] = useState("");
  const [accessType, setAccessType] = useState<AccessType>("link");
  const [accessValue, setAccessValue] = useState("");
  const [accessUsername, setAccessUsername] = useState("");
  const [accessPassword, setAccessPassword] = useState("");
  const [accessNotes, setAccessNotes] = useState("");

  // System form state
  const [systemName, setSystemName] = useState("");
  const [systemDescription, setSystemDescription] = useState("");
  const [systemVersion, setSystemVersion] = useState("");
  const [systemUrl, setSystemUrl] = useState("");
  const [editingSystem, setEditingSystem] = useState<System | null>(null);

  // User form state
  const [userProfileId, setUserProfileId] = useState("Nenhum");
  const [userName, setUserName] = useState("");
  const [userAvatarUrl, setUserAvatarUrl] = useState("");
  const [userRole, setUserRole] = useState<Role>("client");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });

  const { data: userProfileData } = useQuery({
    queryKey: ["profile", selected?.id],
    queryFn: () => api.listUserProfile(selected!.id),
    enabled: !!selected?.id,
  });

  const { data: accesses } = useQuery({
    queryKey: ["customer-accesses", selected?.id],
    queryFn: () => api.listCustomerAccesses(selected!.id),
    enabled: !!selected?.id,
  });

  const { data: systems } = useQuery({
    queryKey: ["customer-systems", selected?.id],
    queryFn: () => api.listSystemsByCustomer(selected!.id),
    enabled: !!selected?.id,
  });

  const { data: users } = useQuery({
    queryKey: ["customer-users", selected?.id],
    queryFn: () => api.listCustomerUsers(selected!.id),
    enabled: !!selected?.id,
  });

  const canSubmit = (f: CForm) => f.name.trim() !== "" && f.document.trim() !== "" && validateCnpj(f.document);

  const createMutation = useMutation({
    mutationFn: (f: CForm) => api.createCustomer({ ...f, tradeName: f.tradeName || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["customers"] }); toast({ title: "Cliente criado!" }); setOpen(false); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, f }: { id: string; f: CForm }) => api.updateCustomer(id, { ...f, tradeName: f.tradeName || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["customers"] }); toast({ title: "Cliente atualizado!" }); setOpen(false); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const createAccessMutation = useMutation({
    mutationFn: () => api.createCustomerAccess(selected!.id, {
      label: accessLabel, type: accessType, value: accessValue,
      username: accessUsername || undefined, password: accessPassword || undefined, notes: accessNotes || undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-accesses", selected?.id] });
      toast({ title: "Acesso adicionado!" });
      setAccessLabel(""); setAccessType("link"); setAccessValue(""); setAccessUsername(""); setAccessPassword(""); setAccessNotes("");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteAccessMutation = useMutation({
    mutationFn: (id: string) => api.deleteCustomerAccess(selected!.id, id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["customer-accesses", selected?.id] }); toast({ title: "Acesso removido!" }); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const createSystemMutation = useMutation({
    mutationFn: () => api.createSystem({
      name: systemName,
      description: systemDescription || undefined,
      customerId: selected!.id,
      version: systemVersion || undefined,
      url: systemUrl || undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-systems", selected?.id] });
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema criado!" });
      setSystemName(""); setSystemDescription(""); setSystemVersion(""); setSystemUrl("");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateSystemMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name: string; description?: string; version?: string; url?: string; status: SystemStatus } }) =>
      api.updateSystem(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-systems", selected?.id] });
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema atualizado!" });
      setEditingSystem(null);
      setSystemName(""); setSystemDescription(""); setSystemVersion(""); setSystemUrl("");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteSystemMutation = useMutation({
    mutationFn: (id: string) => api.deleteSystem(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-systems", selected?.id] });
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema removido!" });
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const createUserMutation = useMutation({
    mutationFn: () => api.createCustomerUser(selected!.id, {
      userId: userProfileId,
      role: userRole,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-users", selected?.id] });
      toast({ title: "Usuário criado!" });
      setUserProfileId(""); setUserName(""); setUserAvatarUrl(""); setUserRole("client");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { role?: Role } }) =>
      api.updateCustomerUser(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-users", selected?.id] });
      toast({ title: "Usuário atualizado!" });
      setEditingUser(null);
      setUserProfileId(""); setUserName(""); setUserAvatarUrl(""); setUserRole("client");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteUserMutation = useMutation({
    mutationFn: (id: string) => api.deleteCustomerUser(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer-users", selected?.id] });
      toast({ title: "Usuário removido!" });
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  function openNew() { setMode("new"); setForm(empty); setSelected(null); setOpen(true); }
  function openView(c: Customer) { setMode("view"); setForm(fromCustomer(c)); setSelected(c); setOpen(true); }
  function startEdit() { setMode("edit"); }

  function startEditSystem(sys: System) {
    setEditingSystem(sys);
    setSystemName(sys.name);
    setSystemDescription(sys.description ?? "");
    setSystemVersion(sys.version ?? "");
    setSystemUrl(sys.url ?? "");
  }

  function cancelEditSystem() {
    setEditingSystem(null);
    setSystemName("");
    setSystemDescription("");
    setSystemVersion("");
    setSystemUrl("");
  }

  function startEditUser(user: UserProfile) {
    setEditingUser(user);
    setUserProfileId(user.id);
    setUserRole(user.role ?? "client");
  }

  function cancelEditUser() {
    setEditingUser(null);
    setUserProfileId("");
    setUserName("");
    setUserAvatarUrl("");
    setUserRole("client");
  }

  function handleSaveSystem() {
    if (editingSystem) {
      updateSystemMutation.mutate({
        id: editingSystem.id,
        data: {
          name: systemName,
          description: systemDescription || undefined,
          version: systemVersion || undefined,
          url: systemUrl || undefined,
          status: editingSystem.status,
        },
      });
    } else {
      createSystemMutation.mutate();
    }
  }

  function handleSaveUser() {
    if (editingUser) {
      updateUserMutation.mutate({
        id: editingUser.id,
        data: {
          role: userRole,
        },
      });
    } else {
      createUserMutation.mutate();
    }
  }

  function handleSave() {
    if (mode === "edit" && selected) updateMutation.mutate({ id: selected.id, f: form });
    else createMutation.mutate(form);
  }

  function handleSaveAsNew() { createMutation.mutate({ ...form }); }

  const setField = (key: keyof CForm, val: string) => setForm((p) => ({ ...p, [key]: val }));
  const isPending = createMutation.isPending || updateMutation.isPending;
  const dialogTitle = mode === "new" ? "Novo Cliente" : mode === "edit" ? "Editar Cliente" : selected?.tradeName || selected?.name || "Cliente";

  const statusLabel: Record<SystemStatus, string> = {
    active: "Ativo",
    inactive: "Inativo",
    maintenance: "Manutenção",
  };

  const roleLabel: Record<Role, string> = {
    admin: "Administrador",
    agent: "Agente",
    client: "Cliente",
  };

  const userOptions = useMemo(() => {
    const base = userProfileData ?? [];
    if (editingUser) {
      const exists = base.some(u => u.id === editingUser.id);
      return exists ? base : [...base, editingUser];
    }
    return base;
  }, [userProfileData, editingUser]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Base de clientes</p>
          <h1 className="text-4xl font-bold font-serif-display">Clientes</h1>
        </div>
        <Button className="gap-2" onClick={openNew}><PlusIcon className="h-4 w-4" /> Novo Cliente</Button>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider w-10"></TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Razão Social</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Nome Fantasia</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">CNPJ</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Contato</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-12"><CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" />Carregando...</TableCell></TableRow>}
            {data?.map((c) => (
              <TableRow key={c.id} className="border-border/40 hover:bg-secondary/30 cursor-pointer" onClick={() => openView(c)}>
                <TableCell>
                  <div className="h-8 w-8 rounded border border-border/40 bg-secondary/30 flex items-center justify-center overflow-hidden">
                    {c.logoUrl ? <img src={c.logoUrl} alt="" className="h-full w-full object-cover" /> : <BuildingsIcon className="h-4 w-4 text-muted-foreground/40" />}
                  </div>
                </TableCell>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell className="text-muted-foreground">{c.tradeName || "—"}</TableCell>
                <TableCell className="text-muted-foreground font-mono text-sm">{c.document}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {c.email && <div>{c.email}</div>}
                  {c.phone && <div>{c.phone}</div>}
                  {!c.email && !c.phone && "—"}
                </TableCell>
                <TableCell>
                  {c.status && (
                    <Badge variant="outline" className={c.status === "active" ? "bg-success/10 text-success border-success/30" : "bg-muted text-muted-foreground"}>
                      {c.status === "active" ? "Ativo" : "Inativo"}
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && <TableRow><TableCell colSpan={6} className="py-16">
              <div className="flex flex-col items-center gap-3 text-muted-foreground">
                <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center"><UsersIcon className="h-5 w-5" /></div>
                <p className="text-sm">Nenhum cliente ainda.</p>
              </div>
            </TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border/60 max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">{dialogTitle}</DialogTitle>
          </DialogHeader>
          <Tabs defaultValue="dados">
            <TabsList>
              <TabsTrigger value="dados">Dados</TabsTrigger>
              {selected && <TabsTrigger value="acessos">Acessos</TabsTrigger>}
              {selected && <TabsTrigger value="sistemas">Sistemas</TabsTrigger>}
              {selected && <TabsTrigger value="usuarios">Usuários</TabsTrigger>}
            </TabsList>
            <TabsContent value="dados">
              <CustomerForm values={form} onChange={mode !== "view" ? setField : undefined} readOnly={mode === "view"} />
            </TabsContent>
            {selected && (
              <TabsContent value="acessos" className="space-y-4 pt-2">
                {/* Access list */}
                <div className="space-y-2">
                  {accesses?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum acesso cadastrado.</p>}
                  {accesses?.map((a) => (
                    <div key={a.id} className="flex items-start justify-between rounded-lg border border-border/40 bg-secondary/20 px-3 py-2 text-sm gap-3">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="mt-0.5 text-muted-foreground shrink-0">{accessTypeIcon[a.type]}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{a.label}</span>
                            <Badge variant="outline" className="text-xs">{accessTypeLabel[a.type]}</Badge>
                          </div>
                          <p className="text-muted-foreground font-mono text-xs break-all">{a.value}</p>
                          {a.username && <p className="text-xs text-muted-foreground">Usuário: {a.username}</p>}
                          {a.password && <p className="text-xs text-muted-foreground">Senha: {"•".repeat(8)}</p>}
                          {a.notes && <p className="text-xs text-muted-foreground mt-1">{a.notes}</p>}
                        </div>
                      </div>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-destructive/70 hover:text-destructive" onClick={() => deleteAccessMutation.mutate(a.id)}>
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
                {/* Add access form */}
                <div className="border-t border-border/60 pt-4 space-y-3">
                  <p className="text-sm font-medium">Adicionar acesso</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Tipo</Label>
                      <Select value={accessType} onValueChange={(v) => setAccessType(v as AccessType)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="vpn">VPN</SelectItem>
                          <SelectItem value="link">Link</SelectItem>
                          <SelectItem value="ip">IP</SelectItem>
                          <SelectItem value="credential">Credencial</SelectItem>
                          <SelectItem value="other">Outro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Label</Label>
                      <Input value={accessLabel} onChange={(e) => setAccessLabel(e.target.value)} placeholder="Ex: VPN Matriz" />
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <Label>Valor (URL, IP, endereço...)</Label>
                      <Input value={accessValue} onChange={(e) => setAccessValue(e.target.value)} placeholder="https://... ou 192.168.1.1" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Usuário</Label>
                      <Input value={accessUsername} onChange={(e) => setAccessUsername(e.target.value)} placeholder="Opcional" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Senha</Label>
                      <Input type="password" value={accessPassword} onChange={(e) => setAccessPassword(e.target.value)} placeholder="Opcional" />
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <Label>Observações</Label>
                      <Input value={accessNotes} onChange={(e) => setAccessNotes(e.target.value)} placeholder="Opcional" />
                    </div>
                  </div>
                  <Button size="sm" onClick={() => createAccessMutation.mutate()} disabled={!accessLabel || !accessValue || createAccessMutation.isPending} className="gap-2">
                    {createAccessMutation.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : <PlusIcon className="h-4 w-4" />}
                    Adicionar
                  </Button>
                </div>
              </TabsContent>
            )}
            {selected && (
              <TabsContent value="sistemas" className="space-y-4 pt-2">
                {/* Systems list */}
                <div className="space-y-2">
                  {systems?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum sistema cadastrado.</p>}
                  {systems?.map((sys) => (
                    <div key={sys.id} className="flex items-start justify-between rounded-lg border border-border/40 bg-secondary/20 px-3 py-2.5 text-sm gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="mt-0.5 text-muted-foreground shrink-0">
                          <HardDrivesIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{sys.name}</span>
                            <Badge
                              variant="outline"
                              className={
                                sys.status === "active"
                                  ? "bg-success/10 text-success border-success/30 text-xs"
                                  : sys.status === "maintenance"
                                  ? "bg-warning/10 text-warning border-warning/30 text-xs"
                                  : "bg-muted text-muted-foreground text-xs"
                              }
                            >
                              {statusLabel[sys.status]}
                            </Badge>
                          </div>
                          {sys.description && <p className="text-muted-foreground text-xs mt-1">{sys.description}</p>}
                          <div className="flex gap-3 mt-1.5 text-xs text-muted-foreground">
                            {sys.version && <span className="font-mono">v{sys.version}</span>}
                            {sys.url && (
                              <a href={sys.url} target="_blank" rel="noopener noreferrer" className="hover:underline truncate" onClick={(e) => e.stopPropagation()}>
                                {sys.url}
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => startEditSystem(sys)}
                        >
                          <PencilSimpleIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive/70 hover:text-destructive"
                          onClick={() => deleteSystemMutation.mutate(sys.id)}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Add/Edit system form */}
                <div className="border-t border-border/60 pt-4 space-y-3">
                  <p className="text-sm font-medium">{editingSystem ? "Editar sistema" : "Adicionar sistema"}</p>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label>Nome *</Label>
                      <Input value={systemName} onChange={(e) => setSystemName(e.target.value)} placeholder="Nome do sistema" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Descrição</Label>
                      <Textarea
                        value={systemDescription}
                        onChange={(e) => setSystemDescription(e.target.value)}
                        placeholder="Descrição do sistema"
                        rows={2}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Versão</Label>
                        <Input value={systemVersion} onChange={(e) => setSystemVersion(e.target.value)} placeholder="1.0.0" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>URL</Label>
                        <Input value={systemUrl} onChange={(e) => setSystemUrl(e.target.value)} placeholder="https://..." />
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveSystem}
                      disabled={!systemName || createSystemMutation.isPending || updateSystemMutation.isPending}
                      className="gap-2"
                    >
                      {(createSystemMutation.isPending || updateSystemMutation.isPending) ? (
                        <CircleNotchIcon className="h-4 w-4 animate-spin" />
                      ) : editingSystem ? (
                        <PencilSimpleIcon className="h-4 w-4" />
                      ) : (
                        <PlusIcon className="h-4 w-4" />
                      )}
                      {editingSystem ? "Atualizar" : "Adicionar"}
                    </Button>
                    {editingSystem && (
                      <Button size="sm" variant="outline" onClick={cancelEditSystem}>
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              </TabsContent>
            )}
            {selected && (
              <TabsContent value="usuarios" className="space-y-4 pt-2">
                {/* Users list */}
                <div className="space-y-2">
                  {users?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum usuário cadastrado.</p>}
                  {users?.map((user) => (
                    <div key={user.id} className="flex items-start justify-between rounded-lg border border-border/40 bg-secondary/20 px-3 py-2.5 text-sm gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="h-8 w-8 rounded-full border border-border/40 bg-secondary/30 flex items-center justify-center overflow-hidden shrink-0">
                          {user.avatarUrl ? (
                            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <UserIcon className="h-4 w-4 text-muted-foreground/40" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{user.name || "Sem nome"}</span>
                            <Badge
                              variant="outline"
                              className={
                                user.role === "admin"
                                  ? "bg-purple-500/10 text-purple-500 border-purple-500/30 text-xs"
                                  : user.role === "agent"
                                  ? "bg-blue-500/10 text-blue-500 border-blue-500/30 text-xs"
                                  : "bg-green-500/10 text-green-500 border-green-500/30 text-xs"
                              }
                            >
                              {roleLabel[user.role ?? "client"]}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">ID: {user.id}</p>
                        </div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => startEditUser(user)}
                        >
                          <PencilSimpleIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive/70 hover:text-destructive"
                          onClick={() => deleteUserMutation.mutate(user.id)}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Add/Edit user form */}
                <div className="border-t border-border/60 pt-4 space-y-3">
                  <p className="text-sm font-medium">{editingUser ? "Editar usuário" : "Adicionar usuário"}</p>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label>Usuário</Label>
                      <Select value={userProfileId} onValueChange={setUserProfileId}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {userOptions?.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              <div className="flex items-center gap-2">
                                <div className="h-2 w-2 rounded-full" />
                                {s.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Papel</Label>
                      <Select value={userRole} onValueChange={(v) => setUserRole(v as Role)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="client">Cliente</SelectItem>
                          <SelectItem value="agent">Agente</SelectItem>
                          <SelectItem value="admin">Administrador</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveUser}
                      disabled={!userProfileId || createUserMutation.isPending || updateUserMutation.isPending}
                      className="gap-2"
                    >
                      {(createUserMutation.isPending || updateUserMutation.isPending) ? (
                        <CircleNotchIcon className="h-4 w-4 animate-spin" />
                      ) : editingUser ? (
                        <PencilSimpleIcon className="h-4 w-4" />
                      ) : (
                        <PlusIcon className="h-4 w-4" />
                      )}
                      {editingUser ? "Atualizar" : "Adicionar"}
                    </Button>
                    {editingUser && (
                      <Button size="sm" variant="outline" onClick={cancelEditUser}>
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              </TabsContent>
            )}
          </Tabs>
          <DialogFooter className="gap-2 flex-wrap">
            {mode === "view" && <Button variant="outline" onClick={startEdit}>Editar</Button>}
            {mode === "view" && <Button variant="outline" onClick={handleSaveAsNew} disabled={isPending}>Novo</Button>}
            {(mode === "edit" || mode === "new") && (
              <>
                <Button variant="outline" onClick={() => mode === "edit" ? setMode("view") : setOpen(false)}>Cancelar</Button>
                {mode === "edit" && <Button variant="outline" onClick={handleSaveAsNew} disabled={isPending}>Novo</Button>}
                <Button onClick={handleSave} disabled={!canSubmit(form) || isPending}>
                  {isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

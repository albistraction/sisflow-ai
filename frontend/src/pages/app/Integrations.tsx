import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, CheckCircleIcon, CircleNotchIcon, CopyIcon, GithubLogoIcon, GitlabLogoIcon, HardDrivesIcon, LinkSimpleIcon, PlusIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, type JenkinsConnection, type JenkinsJob } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Integrations() {
  return <div className="sf-page max-w-6xl">
    <div className="sf-page-header"><div><p className="sf-eyebrow">Configurações</p><h1 className="text-2xl font-semibold">Integrações de engenharia</h1><p className="text-sm text-muted-foreground">Código, automação e rastreabilidade em um único fluxo.</p></div></div>
    <Tabs defaultValue="scm"><TabsList><TabsTrigger value="scm">GitHub e GitLab</TabsTrigger><TabsTrigger value="jenkins">Jenkins</TabsTrigger></TabsList>
      <TabsContent value="scm" className="mt-4"><ScmSettings /></TabsContent>
      <TabsContent value="jenkins" className="mt-4"><JenkinsSettings /></TabsContent>
    </Tabs>
  </div>;
}

function ScmSettings() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<"GITHUB" | "GITLAB">("GITHUB");
  const [projectId, setProjectId] = useState("");
  const [owner, setOwner] = useState(""); const [repo, setRepo] = useState("");
  const [token, setToken] = useState(""); const [webhookSecret, setWebhookSecret] = useState(""); const [baseUrl, setBaseUrl] = useState("");
  const { data = [] } = useQuery({ queryKey: ["integrations"], queryFn: api.listIntegrations });
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const create = useMutation({ mutationFn: () => api.createIntegration({ provider, projectId: projectId || undefined, repositoryOwner: owner, repositoryName: repo, accessToken: token, webhookSecret, baseUrl: baseUrl || undefined }), onSuccess: () => { client.invalidateQueries({ queryKey: ["integrations"] }); setOpen(false); setToken(""); setWebhookSecret(""); setOwner(""); setRepo(""); toast.success("Repositório conectado"); } });
  const remove = useMutation({ mutationFn: api.deleteIntegration, onSuccess: () => client.invalidateQueries({ queryKey: ["integrations"] }) });
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><div><h2 className="font-semibold">Controle de versão</h2><p className="text-sm text-muted-foreground">Vincule commits, branches e pull/merge requests aos work items.</p></div>
      <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm"><PlusIcon className="mr-2 h-4 w-4" />Conectar repositório</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Conectar controle de versão</DialogTitle></DialogHeader><div className="space-y-4">
        <Field label="Provider"><Select value={provider} onValueChange={(v:"GITHUB"|"GITLAB")=>setProvider(v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="GITHUB">GitHub</SelectItem><SelectItem value="GITLAB">GitLab</SelectItem></SelectContent></Select></Field>
        <Field label="Projeto"><Select value={projectId} onValueChange={setProjectId}><SelectTrigger><SelectValue placeholder="Projeto relacionado" /></SelectTrigger><SelectContent>{projects.map(p=><SelectItem key={p.id} value={p.id}>{p.projectKey} · {p.name}</SelectItem>)}</SelectContent></Select></Field>
        {provider === "GITLAB" && <Field label="URL do GitLab"><Input value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} placeholder="https://gitlab.com" /></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="Owner / grupo"><Input value={owner} onChange={e=>setOwner(e.target.value)} /></Field><Field label="Repositório"><Input value={repo} onChange={e=>setRepo(e.target.value)} /></Field></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Access token"><Input type="password" value={token} onChange={e=>setToken(e.target.value)} /></Field><Field label="Webhook secret"><Input type="password" value={webhookSecret} onChange={e=>setWebhookSecret(e.target.value)} /></Field></div>
        <p className="text-xs text-muted-foreground">Segredos são criptografados e nunca retornam pela API.</p><Button className="w-full" disabled={!owner||!repo||webhookSecret.length<32||create.isPending} onClick={()=>create.mutate()}>Conectar</Button>
      </div></DialogContent></Dialog></div>
    <div className="grid gap-3">{data.map(item=>{const Icon=item.provider==="GITHUB"?GithubLogoIcon:GitlabLogoIcon;const webhook=`${window.location.origin}/api/integrations/webhooks/${item.provider.toLowerCase()}/${item.id}`;return <div key={item.id} className="sf-panel flex items-center gap-4 p-4"><Icon className="h-5 w-5"/><div className="min-w-0 flex-1"><p className="font-medium">{item.repositoryOwner}/{item.repositoryName}</p><p className="truncate text-xs text-muted-foreground">Webhook: {webhook}</p></div><Badge variant="outline"><LinkSimpleIcon className="mr-1 h-3 w-3"/>Conectado</Badge><Button variant="ghost" size="icon" onClick={()=>remove.mutate(item.id)}><TrashIcon className="h-4 w-4"/></Button></div>})}{!data.length&&<Empty text="Conecte GitHub ou GitLab para rastrear mudanças de código."/>}</div>
  </div>;
}

function JenkinsSettings() {
  const qc = useQueryClient(); const {data:projects=[]}=useQuery({queryKey:["projects"],queryFn:api.listProjects});
  const {data:connections=[]}=useQuery({queryKey:["jenkins-connections"],queryFn:api.listJenkinsConnections});
  const [open,setOpen]=useState(false); const [projectId,setProjectId]=useState(""); const [name,setName]=useState(""); const [baseUrl,setBaseUrl]=useState(""); const [username,setUsername]=useState(""); const [apiToken,setApiToken]=useState(""); const [created,setCreated]=useState<JenkinsConnection>();
  const [discovering,setDiscovering]=useState<JenkinsConnection>(); const [jobs,setJobs]=useState<JenkinsJob[]>([]);
  const create=useMutation({mutationFn:()=>api.createJenkinsConnection({projectId,name,baseUrl,username,apiToken}),onSuccess:c=>{qc.invalidateQueries({queryKey:["jenkins-connections"]});setCreated(c);setApiToken("");setOpen(false);toast.success(c.verified?"Jenkins conectado":"Conexão salva; revise o diagnóstico");}});
  const test=useMutation({mutationFn:api.testJenkinsConnection,onSuccess:()=>qc.invalidateQueries({queryKey:["jenkins-connections"]})});
  const remove=useMutation({mutationFn:api.deleteJenkinsConnection,onSuccess:()=>qc.invalidateQueries({queryKey:["jenkins-connections"]})});
  const discover=async(c:JenkinsConnection)=>{setDiscovering(c);setJobs([]);try{setJobs(await api.discoverJenkinsJobs(c.id));}catch(e){toast.error(e instanceof Error?e.message:"Falha ao ler jobs");}};
  const register=useMutation({mutationFn:({job,connection}:{job:JenkinsJob;connection:JenkinsConnection})=>api.registerJenkinsJob(connection.id,{fullName:job.fullName,displayName:job.name}),onSuccess:()=>toast.success("Job adicionado ao Delivery Center")});
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><div><h2 className="font-semibold">Jenkins controllers</h2><p className="text-sm text-muted-foreground">Descubra jobs, dispare builds e acompanhe fila, resultado e logs.</p></div><Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm"><PlusIcon className="mr-2 h-4 w-4"/>Conectar Jenkins</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Nova conexão Jenkins</DialogTitle></DialogHeader><div className="space-y-4">
      <Field label="Projeto"><Select value={projectId} onValueChange={setProjectId}><SelectTrigger><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent>{projects.map(p=><SelectItem key={p.id} value={p.id}>{p.projectKey} · {p.name}</SelectItem>)}</SelectContent></Select></Field>
      <Field label="Nome da conexão"><Input value={name} onChange={e=>setName(e.target.value)} placeholder="Jenkins Produção"/></Field><Field label="URL"><Input value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} placeholder="https://jenkins.example.com"/></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Usuário"><Input value={username} onChange={e=>setUsername(e.target.value)}/></Field><Field label="API token"><Input type="password" value={apiToken} onChange={e=>setApiToken(e.target.value)}/></Field></div>
      <p className="rounded-md bg-secondary p-3 text-xs text-muted-foreground">Use um API token de uma conta técnica com apenas leitura de jobs e permissão de build nos jobs necessários.</p><Button className="w-full" disabled={!projectId||!name||!baseUrl||!username||!apiToken||create.isPending} onClick={()=>create.mutate()}>{create.isPending&&<CircleNotchIcon className="mr-2 h-4 w-4 animate-spin"/>}Salvar e testar</Button>
    </div></DialogContent></Dialog></div>
    {created?.webhookSecret&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"><div className="flex items-start gap-3"><WarningIcon className="mt-0.5 h-5 w-5"/><div className="min-w-0 flex-1"><p className="font-semibold">Copie agora o segredo do callback</p><p className="text-xs">Ele não será exibido novamente.</p><code className="mt-2 block overflow-auto rounded bg-white p-2 text-xs">{created.webhookSecret}</code></div><Button variant="outline" size="sm" onClick={()=>navigator.clipboard.writeText(created.webhookSecret!)}><CopyIcon className="mr-1 h-3.5 w-3.5"/>Copiar</Button></div></div>}
    <div className="grid gap-3">{connections.map(c=><div key={c.id} className="sf-panel p-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><HardDrivesIcon className="h-5 w-5"/></span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="font-semibold">{c.name}</p><Badge variant={c.verified?"secondary":"destructive"}>{c.verified?"Conectado":"Atenção"}</Badge>{c.version&&<Badge variant="outline">v{c.version}</Badge>}</div><p className="truncate text-xs text-muted-foreground">{c.projectName} · {c.baseUrl} · {c.username}</p>{c.lastError&&<p className="mt-1 text-xs text-destructive">{c.lastError}</p>}</div><Button variant="outline" size="sm" onClick={()=>test.mutate(c.id)}><ArrowsClockwiseIcon className={`mr-1 h-3.5 w-3.5 ${test.isPending?"animate-spin":""}`}/>Testar</Button><Button size="sm" disabled={!c.verified} onClick={()=>discover(c)}>Descobrir jobs</Button><Button variant="ghost" size="icon" onClick={()=>remove.mutate(c.id)}><TrashIcon className="h-4 w-4"/></Button></div></div>)}{!connections.length&&<Empty text="Conecte um Jenkins para trazer jobs e builds ao Delivery Center."/>}</div>
    {discovering&&<div className="sf-panel"><header className="border-b p-4"><h3 className="font-semibold">Jobs em {discovering.name}</h3><p className="text-xs text-muted-foreground">{jobs.length} jobs encontrados. Pastas e multibranch são preservados.</p></header><div className="max-h-[420px] divide-y overflow-auto">{jobs.map(job=><div key={job.fullName} className="flex items-center gap-3 p-3 text-sm"><span className={`h-2.5 w-2.5 rounded-full ${job.color.startsWith("blue")?"bg-emerald-500":job.color.startsWith("red")?"bg-red-500":"bg-slate-400"}`}/><div className="min-w-0 flex-1"><p className="font-medium">{job.name}</p><p className="truncate text-xs text-muted-foreground">{job.fullName}</p></div><Button size="sm" variant="outline" disabled={register.isPending} onClick={()=>register.mutate({job,connection:discovering})}><PlusIcon className="mr-1 h-3.5 w-3.5"/>Adicionar ao Delivery</Button></div>)}</div></div>}
  </div>;
}

function Field({label,children}:{label:string;children:React.ReactNode}){return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>}
function Empty({text}:{text:string}){return <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">{text}</div>}

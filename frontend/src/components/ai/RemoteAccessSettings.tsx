import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleNotchIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { aiApi, errorMessage, type RemoteAccess } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AdminOnly } from "@/components/ProtectedComponent";

const FIELDS: Array<{ key: keyof RemoteAccess; label: string; placeholder: string; hint?: string }> = [
  { key: "idServer", label: "Servidor de ID (hbbs)", placeholder: "rustdesk.suaempresa.com", hint: "Host (e porta, se não for 21116) do hbbs." },
  { key: "relayServer", label: "Servidor de relay (hbbr)", placeholder: "rustdesk.suaempresa.com", hint: "Normalmente o mesmo host; porta 21117." },
  { key: "publicKey", label: "Chave pública", placeholder: "conteúdo de id_ed25519.pub", hint: "Gerada pelo hbbs na primeira execução (arquivo id_ed25519.pub)." },
  { key: "apiServer", label: "Servidor de API (opcional)", placeholder: "https://rustdesk.suaempresa.com", hint: "Só para RustDesk Server Pro ou API compatível." },
  { key: "webClientUrl", label: "Web client (HTTPS)", placeholder: "https://rustdesk.suaempresa.com/web", hint: "Onde o cliente web do RustDesk é servido. Precisa de HTTPS e WebSocket (wss) para o hbbs/hbbr." },
  { key: "linkTemplate", label: "Link para abrir uma sessão", placeholder: "{webClient}/#/{id}", hint: "Placeholders: {webClient} {id} {idServer} {key}. Ajuste conforme o seu web client." },
  { key: "configString", label: "String de configuração (opcional)", placeholder: "exportada em RustDesk → Rede → Exportar configuração", hint: "O comando 'sisflow-agent rustdesk setup' aplica no RustDesk da máquina do runner." },
];

/** Tenant's private RustDesk server: how the app opens a session to a runner machine. */
export function RemoteAccessSettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["ai-remote-access"], queryFn: aiApi.remoteAccess });
  const [form, setForm] = useState<Partial<RemoteAccess>>({});
  useEffect(() => { if (data) setForm(data); }, [data]);
  const save = useMutation({
    mutationFn: () => aiApi.saveRemoteAccess(Object.fromEntries(FIELDS.map((f) => [f.key, (form[f.key] as string | undefined)?.trim() || null]))),
    onSuccess: (r) => { qc.setQueryData(["ai-remote-access"], r); toast.success("Acesso remoto salvo"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (isLoading) return <CircleNotchIcon className="h-5 w-5 animate-spin" />;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="sf-panel space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Servidor RustDesk privado</h2>
          <p className="text-sm text-muted-foreground">Usado em “Acessar máquina” (runs e Máquinas) para abrir a tela do runner no navegador. Nada daqui é segredo: a senha de acesso fica só no RustDesk de cada máquina.</p>
        </div>
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-1">
            <Label htmlFor={`ra-${f.key}`}>{f.label}</Label>
            <Input id={`ra-${f.key}`} value={(form[f.key] as string | undefined) ?? ""} placeholder={f.placeholder}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className={f.key === "publicKey" || f.key === "configString" ? "font-mono text-xs" : ""} />
            {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
          </div>
        ))}
        <AdminOnly fallback={<p className="text-xs text-muted-foreground">Só administradores alteram estes dados.</p>}>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" /> : <FloppyDiskIcon className="mr-2 h-4 w-4" />}Salvar
          </Button>
        </AdminOnly>
      </div>
      <div className="sf-panel h-fit space-y-3 p-5 text-sm">
        <h3 className="font-semibold">Como montar</h3>
        <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
          <li>Suba o servidor com <code>deploy/rustdesk/docker-compose.yml</code> (hbbs + hbbr + proxy HTTPS com WebSocket). Guia em <code>docs/REMOTE_ACCESS.md</code>.</li>
          <li>Copie a chave de <code>data/id_ed25519.pub</code> e preencha os campos ao lado.</li>
          <li>Na máquina do runner: instale o RustDesk, rode <code>sisflow-agent rustdesk setup</code> e defina uma <b>senha permanente</b>.</li>
          <li>Reinicie o <code>sisflow-agent monitor</code>: o ID do RustDesk aparece em <b>Máquinas</b> e nos runs.</li>
        </ol>
      </div>
    </div>
  );
}

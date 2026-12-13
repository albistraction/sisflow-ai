import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowSquareOutIcon, ArrowsOutSimpleIcon, CopyIcon, MonitorIcon, MonitorPlayIcon, ScreencastIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { aiApi, runnerHasScreen, rustdeskAppLink, rustdeskWebLink, type RunnerView } from "@/lib/ai";
import { RemoteScreenDialog } from "@/components/ai/RemoteScreen";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/**
 * "Acessar máquina": the runner's screen in the app over WebRTC (peer to peer, runner 0.3.0+), plus — when the machine
 * has RustDesk — a RustDesk session (web client of the tenant's server, or the installed app).
 */
export function RemoteAccessButton({ runner, size = "sm" }: { runner?: RunnerView | null; size?: "sm" | "default" }) {
  const { data: ra } = useQuery({ queryKey: ["ai-remote-access"], queryFn: aiApi.remoteAccess, staleTime: 5 * 60_000 });
  const [embedded, setEmbedded] = useState(false);
  const [screen, setScreen] = useState(false);
  if (!runner) return null;
  const id = runner.rustdeskId;
  const web = rustdeskWebLink(ra, id);
  const canScreen = runnerHasScreen(runner);
  const screenDialog = canScreen && <RemoteScreenDialog runner={runner} open={screen} onOpenChange={setScreen} />;
  if (!id) {
    if (canScreen) {
      return (
        <>
          <Button size={size} variant="outline" disabled={!runner.online} onClick={() => setScreen(true)}
            title={runner.online ? "Ver e controlar a tela desta máquina (conexão direta)" : "Runner offline: inicie 'sisflow-agent monitor' na máquina"}>
            <ScreencastIcon className={`mr-2 h-4 w-4 ${runner.online ? "text-emerald-600" : "text-muted-foreground"}`} />Acessar máquina
          </Button>
          {screenDialog}
        </>
      );
    }
    return (
      <Button size={size} variant="outline" disabled title="Atualize o runner (sisflow-agent 0.3.0+) para ver a tela pelo app, ou instale o RustDesk na máquina">
        <MonitorPlayIcon className="mr-2 h-4 w-4" />Sem acesso remoto
      </Button>
    );
  }
  const copy = () => navigator.clipboard.writeText(id).then(() => toast.success("ID copiado"));
  return (
    <>
      {screenDialog}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size={size} variant="outline" title={`RustDesk ${id}${runner.online ? "" : " · runner offline (a máquina pode estar ligada mesmo assim)"}`}>
            <MonitorIcon className={`mr-2 h-4 w-4 ${runner.online ? "text-emerald-600" : "text-muted-foreground"}`} />Acessar máquina
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{runner.name} · RustDesk <span className="font-mono">{id}</span></DropdownMenuLabel>
          <DropdownMenuSeparator />
          {canScreen && (
            <>
              <DropdownMenuItem disabled={!runner.online} onClick={() => setScreen(true)}><ScreencastIcon className="mr-2 h-4 w-4" />Ver e controlar a tela (direto)</DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {web ? (
            <>
              <DropdownMenuItem onClick={() => setEmbedded(true)}><ArrowsOutSimpleIcon className="mr-2 h-4 w-4" />Abrir aqui no navegador</DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.open(web, "_blank", "noopener")}><ArrowSquareOutIcon className="mr-2 h-4 w-4" />Abrir em nova aba</DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem asChild><Link to="/app/ai/settings?tab=remote"><ArrowSquareOutIcon className="mr-2 h-4 w-4" />Configurar o web client do RustDesk</Link></DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => { window.location.href = rustdeskAppLink(id); }}><MonitorIcon className="mr-2 h-4 w-4" />Abrir no app RustDesk</DropdownMenuItem>
          <DropdownMenuItem onClick={copy}><CopyIcon className="mr-2 h-4 w-4" />Copiar ID</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {web && (
        <Dialog open={embedded} onOpenChange={setEmbedded}>
          <DialogContent className="flex h-[92vh] max-w-[96vw] flex-col gap-2 p-3 sm:max-w-[96vw]">
            <DialogHeader className="flex-row items-center justify-between space-y-0 pr-8">
              <DialogTitle className="text-sm">{runner.name} · RustDesk <span className="font-mono">{id}</span></DialogTitle>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={copy}><CopyIcon className="mr-1.5 h-3.5 w-3.5" />ID</Button>
                <Button size="sm" variant="ghost" onClick={() => window.open(web, "_blank", "noopener")}><ArrowSquareOutIcon className="mr-1.5 h-3.5 w-3.5" />Nova aba</Button>
              </div>
            </DialogHeader>
            <iframe src={web} title="RustDesk" className="min-h-0 flex-1 rounded-md border bg-black"
              allow="clipboard-read; clipboard-write; fullscreen; autoplay" />
            <p className="text-[11px] text-muted-foreground">Se a tela ficar em branco, o web client não permite ser embutido: use “Nova aba”. A senha é a permanente definida no RustDesk da máquina.</p>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

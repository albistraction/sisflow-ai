import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowCounterClockwiseIcon, ArrowsOutIcon, CircleNotchIcon, ClipboardTextIcon, CursorClickIcon, CursorIcon, PlugIcon } from "@phosphor-icons/react";
import { screenAnswer, type RunnerView } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

type Phase = "offer" | "waiting" | "connecting" | "connected" | "failed" | "closed";
const PHASE_LABEL: Record<Phase, string> = {
  offer: "Preparando…", waiting: "Chamando a máquina…", connecting: "Conectando direto à máquina…",
  connected: "Conectado", failed: "Falhou", closed: "Encerrado",
};

function waitIce(pc: RTCPeerConnection, ms: number) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const t = setTimeout(resolve, ms);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); resolve(); } });
  });
}

/** Screen of a runner machine, peer to peer (WebRTC): the stream never goes through the SisFlow server. */
export function RemoteScreenDialog({ runner, open, onOpenChange }: { runner: RunnerView; open: boolean; onOpenChange: (o: boolean) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const chRef = useRef<RTCDataChannel | null>(null);
  const pressed = useRef(new Set<string>());
  const [phase, setPhase] = useState<Phase>("offer");
  const [error, setError] = useState<string | null>(null);
  const [control, setControl] = useState(true);
  const [paste, setPaste] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const send = useCallback((e: object) => {
    const ch = chRef.current;
    if (ch?.readyState === "open") ch.send(JSON.stringify(e));
  }, []);

  const hangUp = useCallback(() => {
    for (const code of pressed.current) send({ t: "k", code, down: false });
    pressed.current.clear();
    send({ t: "bye" });
    setTimeout(() => { pcRef.current?.close(); pcRef.current = null; chRef.current = null; }, 150);
  }, [send]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPhase("offer");
    setError(null);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    pcRef.current = pc;
    pc.addTransceiver("video", { direction: "recvonly" });
    const ch = pc.createDataChannel("input", { ordered: true });
    chRef.current = ch;
    pc.ontrack = (ev) => { if (videoRef.current) videoRef.current.srcObject = ev.streams[0] ?? new MediaStream([ev.track]); };
    let failTimer: ReturnType<typeof setTimeout> | undefined;
    pc.onconnectionstatechange = () => {
      if (cancelled) return;
      const s = pc.connectionState;
      if (s === "connected") { clearTimeout(failTimer); setPhase("connected"); boxRef.current?.focus(); }
      else if (s === "failed") {
        setPhase("failed");
        setError("Não foi possível conectar direto à máquina. A rede de um dos lados bloqueia conexões ponto a ponto (NAT restritivo ou firewall de UDP).");
      } else if (s === "closed") setPhase("closed");
    };
    (async () => {
      try {
        await pc.setLocalDescription(await pc.createOffer());
        await waitIce(pc, 4000);
        if (cancelled) return;
        setPhase("waiting");
        const answer = await screenAnswer(runner.id, pc.localDescription!.sdp);
        if (cancelled) return;
        setPhase("connecting");
        await pc.setRemoteDescription(answer);
        failTimer = setTimeout(() => {
          if (!cancelled && pc.connectionState !== "connected") {
            setPhase("failed");
            setError("A máquina respondeu, mas a conexão direta não fechou em 25 s (provável bloqueio de UDP/NAT na rede).");
          }
        }, 25_000);
      } catch (e) {
        if (!cancelled) { setPhase("failed"); setError(e instanceof Error ? e.message : String(e)); }
      }
    })();
    return () => { cancelled = true; clearTimeout(failTimer); hangUp(); };
  }, [open, runner.id, attempt, hangUp]);

  /** Pointer position → 0..1 of the remote screen, ignoring the letterbox around the video. */
  const point = (ev: { clientX: number; clientY: number }) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const r = v.getBoundingClientRect();
    const scale = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
    const w = v.videoWidth * scale, h = v.videoHeight * scale;
    const x = (ev.clientX - r.left - (r.width - w) / 2) / w;
    const y = (ev.clientY - r.top - (r.height - h) / 2) / h;
    if (x < 0 || y < 0 || x > 1 || y > 1) return null;
    return { x, y };
  };

  const moveFrame = useRef<number | null>(null);
  const lastMove = useRef<{ x: number; y: number } | null>(null);
  const live = phase === "connected" && control;

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !live) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); send({ t: "w", dy: Math.round(e.deltaY), dx: Math.round(e.deltaX) }); };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [live, send]);

  const releaseKeys = () => { for (const code of pressed.current) send({ t: "k", code, down: false }); pressed.current.clear(); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) hangUp(); onOpenChange(o); }}>
      <DialogContent className="flex h-[94vh] max-w-[97vw] flex-col gap-2 p-3 sm:max-w-[97vw]">
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pr-8">
          <DialogTitle className="flex items-center gap-2 text-sm">
            {runner.name}
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-normal ${phase === "connected" ? "bg-emerald-100 text-emerald-800" : phase === "failed" ? "bg-red-100 text-red-800" : "bg-muted text-muted-foreground"}`}>
              {phase !== "connected" && phase !== "failed" && phase !== "closed" && <CircleNotchIcon className="mr-1 inline h-3 w-3 animate-spin" />}
              {PHASE_LABEL[phase]}
            </span>
          </DialogTitle>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant={control ? "secondary" : "ghost"} onClick={() => { releaseKeys(); setControl(!control); }} title="Alternar entre controlar e só ver">
              {control ? <CursorClickIcon className="mr-1.5 h-3.5 w-3.5" /> : <CursorIcon className="mr-1.5 h-3.5 w-3.5" />}{control ? "Controlando" : "Só vendo"}
            </Button>
            <Button size="sm" variant="ghost" disabled={phase !== "connected"} onClick={() => setPaste("")}><ClipboardTextIcon className="mr-1.5 h-3.5 w-3.5" />Colar texto</Button>
            <Button size="sm" variant="ghost" onClick={() => boxRef.current?.requestFullscreen?.()}><ArrowsOutIcon className="mr-1.5 h-3.5 w-3.5" />Tela cheia</Button>
            {(phase === "failed" || phase === "closed") && <Button size="sm" variant="ghost" onClick={() => setAttempt((n) => n + 1)}><ArrowCounterClockwiseIcon className="mr-1.5 h-3.5 w-3.5" />Tentar de novo</Button>}
            <Button size="sm" variant="ghost" onClick={() => { hangUp(); onOpenChange(false); }}><PlugIcon className="mr-1.5 h-3.5 w-3.5" />Desconectar</Button>
          </div>
        </DialogHeader>
        <div
          ref={boxRef}
          tabIndex={0}
          className={`relative min-h-0 flex-1 overflow-hidden rounded-md bg-black outline-none focus:ring-2 focus:ring-primary/60 ${live ? "cursor-default" : ""}`}
          onContextMenu={(e) => live && e.preventDefault()}
          onPointerMove={(e) => {
            if (!live) return;
            const p = point(e);
            if (!p) return;
            lastMove.current = p;
            if (moveFrame.current === null) moveFrame.current = requestAnimationFrame(() => { moveFrame.current = null; if (lastMove.current) send({ t: "m", ...lastMove.current }); });
          }}
          onPointerDown={(e) => {
            boxRef.current?.focus();
            if (!live) return;
            const p = point(e);
            if (!p) return;
            e.preventDefault();
            (e.target as Element).setPointerCapture?.(e.pointerId);
            send({ t: "b", b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0, down: true, ...p });
          }}
          onPointerUp={(e) => {
            if (!live) return;
            const p = point(e) ?? lastMove.current ?? undefined;
            send({ t: "b", b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0, down: false, ...(p ?? {}) });
          }}
          onKeyDown={(e) => {
            if (!live) return;
            e.preventDefault();
            pressed.current.add(e.code);
            send({ t: "k", code: e.code, down: true });
          }}
          onKeyUp={(e) => {
            if (!live) return;
            e.preventDefault();
            pressed.current.delete(e.code);
            send({ t: "k", code: e.code, down: false });
          }}
          onBlur={releaseKeys}
        >
          <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain" />
          {phase !== "connected" && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/80">
              {phase === "failed" ? <p className="max-w-lg">{error}</p> : <p className="flex items-center gap-2"><CircleNotchIcon className="h-4 w-4 animate-spin" />{PHASE_LABEL[phase]}</p>}
            </div>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Conexão direta (WebRTC) entre este navegador e a máquina: a imagem não passa pelo servidor do SisFlow. Clique na tela para mandar o teclado;
          atalhos do sistema (Ctrl+Alt+Del, Win+L) e telas de UAC/bloqueio não são alcançáveis.
        </p>
        {paste !== null && (
          <div className="flex gap-2">
            <Textarea autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Texto a digitar na máquina" className="min-h-[60px] flex-1 font-mono text-xs" />
            <div className="flex flex-col gap-1.5">
              <Button size="sm" onClick={() => { send({ t: "txt", s: paste }); setPaste(null); boxRef.current?.focus(); }} disabled={!paste}>Digitar</Button>
              <Button size="sm" variant="ghost" onClick={() => setPaste(null)}>Cancelar</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

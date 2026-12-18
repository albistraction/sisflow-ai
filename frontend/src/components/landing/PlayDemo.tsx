import { useEffect, useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowCounterClockwiseIcon, CheckIcon, CircleNotchIcon, GitPullRequestIcon, PlayIcon, StopIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/**
 * The landing page's one bright moment: a small SisFlow board where the visitor presses Play on a card and watches
 * the run the product would do (the default workflow's real steps), until the card lands in review with its PR.
 * Example data only; nothing leaves the page. The run can be stopped midway, as in the product.
 */

type Column = "todo" | "doing" | "review";
type StepState = "waiting" | "running" | "done" | "canceled";
type RunState = "idle" | "queued" | "running" | "succeeded" | "canceled";

const STEPS = [
  { kind: "AGENT", title: "Implementar com Claude Code", result: "3 arquivos alterados, 48 testes passando" },
  { kind: "GIT_COMMIT", title: "Commit", result: "feat: login por link mágico (SF-142)" },
  { kind: "GIT_PUSH", title: "Push da branch", result: "ai/SF-142-login-link-magico" },
  { kind: "OPEN_PR", title: "Abrir pull request", result: "#318 aberto em loja-online" },
  { kind: "SET_STATE", title: "Mover o card", result: "Em revisão" },
] as const;

const AGENT_LOG = [
  "Lendo src/auth: 6 arquivos",
  "Criando MagicLinkService.java",
  "./mvnw test: 48 passaram, 0 falharam",
];

type Frame = { at: number; run: RunState; column: Column; step: number; stepDone: boolean; logs: number };

/** The run as a timeline. `step` is the step in progress (or last done); times in ms after Play. */
const FRAMES: Frame[] = [
  { at: 0, run: "queued", column: "todo", step: -1, stepDone: false, logs: 0 },
  { at: 800, run: "running", column: "doing", step: 0, stepDone: false, logs: 0 },
  { at: 1500, run: "running", column: "doing", step: 0, stepDone: false, logs: 1 },
  { at: 2300, run: "running", column: "doing", step: 0, stepDone: false, logs: 2 },
  { at: 3300, run: "running", column: "doing", step: 0, stepDone: false, logs: 3 },
  { at: 4100, run: "running", column: "doing", step: 1, stepDone: false, logs: 3 },
  { at: 4600, run: "running", column: "doing", step: 2, stepDone: false, logs: 3 },
  { at: 5200, run: "running", column: "doing", step: 3, stepDone: false, logs: 3 },
  { at: 6300, run: "running", column: "doing", step: 4, stepDone: false, logs: 3 },
  { at: 6900, run: "succeeded", column: "review", step: 4, stepDone: true, logs: 3 },
];

const IDLE: Frame = { at: 0, run: "idle", column: "todo", step: -1, stepDone: false, logs: 0 };

const COLUMNS: { id: Column; title: string }[] = [
  { id: "todo", title: "A fazer" },
  { id: "doing", title: "Em andamento" },
  { id: "review", title: "Em revisão" },
];

const OTHER_CARDS: { id: string; title: string; column: Column; who: string; pr?: string }[] = [
  { id: "SF-147", title: "Exportar pedidos em CSV", column: "todo", who: "RS" },
  { id: "SF-139", title: "Corrigir arredondamento do frete", column: "doing", who: "MA" },
  { id: "SF-135", title: "Página de status do pedido", column: "review", who: "JP", pr: "#312" },
];

const moveEase = [0.645, 0.045, 0.355, 1] as const;

function stepState(index: number, frame: Frame, canceledAt: number | null): StepState {
  if (canceledAt !== null && index === canceledAt) return "canceled";
  if (index < frame.step || (index === frame.step && frame.stepDone)) return "done";
  if (index === frame.step && canceledAt === null) return "running";
  return "waiting";
}

export function PlayDemo() {
  const reduce = useReducedMotion();
  const [frame, setFrame] = useState<Frame>(IDLE);
  const [canceledAt, setCanceledAt] = useState<number | null>(null);
  const timers = useRef<number[]>([]);

  const clear = () => { timers.current.forEach(window.clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  const play = () => {
    clear();
    setCanceledAt(null);
    FRAMES.forEach((f) => { timers.current.push(window.setTimeout(() => setFrame(f), f.at)); });
  };
  const stop = () => {
    clear();
    setCanceledAt(Math.max(frame.step, 0));
    setFrame((f) => ({ ...f, run: "canceled" }));
  };
  const reset = () => { clear(); setCanceledAt(null); setFrame(IDLE); };

  const active = frame.run === "queued" || frame.run === "running";
  const layout = { duration: reduce ? 0 : 0.45, ease: moveEase };

  const runTitle = {
    idle: "Nenhum run ainda",
    queued: "Na fila",
    running: "Rodando no dev-notebook",
    succeeded: "Concluído em 7 s",
    canceled: "Run cancelado",
  }[frame.run];

  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-md)]">
      {/* The app's own top bar, so the demo reads as the product, not an illustration of it. */}
      <div className="flex h-10 items-center gap-2 border-b bg-card px-4 text-[13px] text-muted-foreground">
        <span className="truncate">Loja Online</span><span aria-hidden="true">/</span>
        <span className="truncate">Boards</span><span aria-hidden="true">/</span>
        <span className="truncate text-foreground">Sprint 14</span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <LayoutGroup>
          <div className="grid gap-3 bg-background/60 p-3 sm:grid-cols-3 sm:p-4" role="group" aria-label="Board de exemplo">
            {COLUMNS.map((column) => {
              const others = OTHER_CARDS.filter((card) => card.column === column.id);
              const hasDemo = frame.column === column.id;
              return (
                <div key={column.id} className="min-w-0">
                  <div className="mb-2 flex items-baseline justify-between px-1 text-[13px]">
                    <span className="font-semibold">{column.title}</span>
                    <span className="tabular-nums text-muted-foreground">{others.length + (hasDemo ? 1 : 0)}</span>
                  </div>
                  <div className="space-y-2">
                    {hasDemo && (
                      <motion.article layoutId="sf-142" transition={{ layout }}
                        className={cn("rounded-md border bg-card p-3 shadow-[var(--shadow-sm)]", frame.run !== "idle" && "border-primary/60")}>
                        <p className="sf-code text-xs text-muted-foreground">SF-142</p>
                        <p className="mt-0.5 text-sm font-medium leading-snug">Login por link mágico no e-mail</p>
                        <div className="mt-3 flex min-h-8 items-center justify-between gap-2">
                          {frame.run === "idle" ? (
                            <button type="button" onClick={play}
                              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-primary/50 bg-accent px-2.5 text-[13px] font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                              <PlayIcon className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />Dar play
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              {active && <CircleNotchIcon className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />}
                              {frame.run === "succeeded" && <GitPullRequestIcon className="h-3.5 w-3.5 text-success" aria-hidden="true" />}
                              {frame.run === "succeeded" ? "PR #318" : frame.run === "canceled" ? "Run cancelado" : frame.run === "queued" ? "Na fila" : "Run em andamento"}
                            </span>
                          )}
                          <Avatar who="IA" />
                        </div>
                      </motion.article>
                    )}
                    {others.map((card) => (
                      <motion.article key={card.id} layout="position" transition={{ layout }} className="rounded-md border bg-card p-3">
                        <p className="sf-code text-xs text-muted-foreground">{card.id}</p>
                        <p className="mt-0.5 text-sm leading-snug">{card.title}</p>
                        <div className="mt-3 flex min-h-8 items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>{card.pr ? `PR ${card.pr}` : ""}</span>
                          <Avatar who={card.who} />
                        </div>
                      </motion.article>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </LayoutGroup>

        {/* The run, as the Runs de IA page shows it. */}
        <section className="flex flex-col border-t lg:min-h-[320px] lg:border-l lg:border-t-0" aria-label="Run do SF-142">
          <header className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
            <div className="min-w-0" aria-live="polite">
              <p className="truncate text-sm font-semibold">{runTitle}</p>
              <p className="sf-code truncate text-xs text-muted-foreground">ai/SF-142-login-link-magico</p>
            </div>
            {active && (
              <button type="button" onClick={stop} className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[13px] font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <StopIcon className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />Parar
              </button>
            )}
            {(frame.run === "succeeded" || frame.run === "canceled") && (
              <button type="button" onClick={reset} className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[13px] font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <ArrowCounterClockwiseIcon className="h-3.5 w-3.5" aria-hidden="true" />Ver de novo
              </button>
            )}
          </header>

          {frame.run === "idle" ? (
            <div className="flex flex-1 flex-col justify-center px-4 py-6">
              <p className="text-sm font-medium">Dê play no SF-142</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                Você vê aqui cada passo do workflow: o agente implementa e testa, faz commit e push, abre o PR e move o card.
              </p>
            </div>
          ) : (
            <ol className="flex-1 space-y-0 px-4 py-3">
                {STEPS.map((step, index) => {
                  const state = stepState(index, frame, canceledAt);
                  if (frame.run !== "canceled" && state === "waiting" && index > frame.step + 1) return null;
                  return (
                    <li key={step.kind} className="sf-step-in relative flex gap-3 pb-3 last:pb-0">
                      <StepDot state={state} />
                      <div className="min-w-0 flex-1 pt-0.5">
                        <p className={cn("text-sm", state === "waiting" ? "text-muted-foreground" : "font-medium")}>
                          {step.title} <span className="sf-code ml-1 text-[11px] font-normal text-muted-foreground">{step.kind}</span>
                        </p>
                        {step.kind === "AGENT" && state !== "waiting" && (
                          <ul className="mt-1 space-y-0.5">
                            {AGENT_LOG.slice(0, frame.logs).map((line) => (
                              <li key={line} className="sf-step-in sf-code truncate text-xs text-muted-foreground">{line}</li>
                            ))}
                          </ul>
                        )}
                        {state === "done" && step.kind !== "AGENT" && <p className="sf-code truncate text-xs text-muted-foreground">{step.result}</p>}
                        {state === "done" && step.kind === "AGENT" && <p className="text-xs text-success">{step.result}</p>}
                        {state === "canceled" && <p className="text-xs text-muted-foreground">Parado aqui. O worktree fica na máquina e “Tentar novamente” continua deste passo.</p>}
                      </div>
                    </li>
                  );
                })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function Avatar({ who }: { who: string }) {
  return <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary text-[10px] font-semibold text-secondary-foreground" aria-hidden="true">{who}</span>;
}

function StepDot({ state }: { state: StepState }) {
  return (
    <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border",
      state === "done" && "border-success bg-success text-white",
      state === "running" && "border-primary text-primary",
      state === "canceled" && "border-muted-foreground text-muted-foreground",
      state === "waiting" && "border-border")}>
      {state === "done" && <CheckIcon className="h-3 w-3" weight="bold" aria-hidden="true" />}
      {state === "running" && <CircleNotchIcon className="h-3 w-3 animate-spin" aria-hidden="true" />}
      {state === "canceled" && <StopIcon className="h-2.5 w-2.5" weight="fill" aria-hidden="true" />}
      <span className="sr-only">{{ done: "concluído", running: "em andamento", canceled: "cancelado", waiting: "aguardando" }[state]}</span>
    </span>
  );
}

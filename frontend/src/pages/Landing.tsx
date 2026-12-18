import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { PlayDemo } from "@/components/landing/PlayDemo";

/** The real setup, in order (docs/AI_PIPELINE.md, "Configuração mínima"). */
const SETUP = [
  { text: "Gere um token do runner em Configurar IA. Ele só abre a API do runner, nada mais do produto.", code: null },
  { text: "Conecte a máquina que vai rodar o código.", code: "sisflow-agent login --url https://sua-instancia --token sfa_…" },
  { text: "Aponte a pasta dos seus clones. Cada repositório vira um projeto, ou se liga ao projeto que já existe.", code: "sisflow-agent repos scan ~/code" },
  { text: "Deixe o monitor rodando. Ele assume os runs dos seus projetos.", code: "sisflow-agent monitor" },
  { text: "Abra um card e dê play.", code: null },
];

const CONTROLS = [
  { term: "Workflow por passos", detail: "Agente, commit, push, PR, mudança de estado, comentário e aprovação. Três modelos prontos para começar." },
  { term: "Aprovação no meio do caminho", detail: "Um passo de aprovação pausa o run até alguém aprovar. Nada vai para o remote antes disso." },
  { term: "Shell desligado por padrão", detail: "Comandos livres só rodam se você ligar na máquina do runner." },
  { term: "Segredos que não voltam", detail: "O token do runner fica guardado só como hash. PAT do Azure DevOps e tokens do GitHub são cifrados e a API nunca os devolve." },
];

const REST = [
  ["Boards", "Kanban com limite de WIP por time, filtros e consultas salvas"],
  ["Backlog e sprints", "Initiative até Task, compromisso da sprint e rollover"],
  ["Roadmap", "Itens por data e saúde de cada entrega"],
  ["Timesheet", "Horas da semana por item, com exportação CSV"],
  ["Suporte", "Fila por severidade e SLA, com escalada automática"],
  ["Entregas", "GitHub Actions e GitLab, ambientes protegidos e rollback"],
  ["Base de conhecimento", "Documentação viva por projeto, pública se você quiser"],
  ["Azure DevOps", "Dê play direto nos work items de uma conexão ADO"],
] as const;

export default function Landing() {
  useEffect(() => { document.title = "SisFlow: dê play num card, receba o pull request"; }, []);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <Link to="/" className="rounded-sm" aria-label="SisFlow, página inicial"><Logo height={26} className="text-foreground" /></Link>
          <Button variant="ghost" size="sm" asChild><Link to="/auth/login">Entrar</Link></Button>
        </div>
      </header>

      <main>
        {/* Hero: what it does, in one sentence, and the product doing it right below. */}
        <section className="mx-auto max-w-[1200px] px-4 pb-16 pt-12 sm:px-6 md:pt-20">
          <div className="max-w-[46rem] animate-fade-up">
            <h1 className="text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.025em] sm:text-[3.25rem] lg:text-[4rem]">
              Dê play num card.<br />Receba o pull request.
            </h1>
            <p className="mt-6 max-w-[38rem] text-lg leading-relaxed text-muted-foreground">
              O SisFlow organiza o trabalho do time em boards, backlog e sprints, como o Azure Boards. Quando um card
              está pronto para código, o Claude Code roda na sua máquina: implementa, testa, abre o PR e move o card para revisão.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button size="lg" asChild className="px-6"><Link to="/auth/register">Criar workspace</Link></Button>
              <Link to="/auth/login" className="rounded-sm text-[15px] font-medium text-primary hover:underline">Já tenho conta</Link>
            </div>
          </div>

          <div className="mt-12 md:mt-16">
            <PlayDemo />
            <p className="mt-3 text-[13px] text-muted-foreground">
              Exemplo com dados fictícios. No uso real, o run acontece na sua máquina, pelo <code className="sf-code">sisflow-agent</code>, e você acompanha ao vivo.
            </p>
          </div>
        </section>

        {/* A real sequence, so it is numbered. */}
        <section className="border-t bg-card" aria-labelledby="setup-title">
          <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div>
              <h2 id="setup-title" className="text-[1.75rem] font-semibold leading-tight sm:text-[2rem]">O código não sai da sua máquina</h2>
              <p className="mt-4 max-w-[32rem] text-base leading-relaxed text-muted-foreground">
                O SisFlow guarda os cards, os workflows e o histórico dos runs. Quem clona, edita e testa é o runner, no seu
                computador, com o seu git e as permissões que o workflow der. Para começar são cinco passos.
              </p>
            </div>
            <ol className="space-y-0">
              {SETUP.map((step, index) => (
                <li key={step.text} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 border-t py-4 first:border-t-0 first:pt-0">
                  <span className="pt-px text-[15px] font-semibold tabular-nums text-primary">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="text-[15px] leading-relaxed">{step.text}</p>
                    {step.code && (
                      <pre className="mt-2 overflow-x-auto rounded-md border bg-background px-3 py-2 text-[13px]"><code>{step.code}</code></pre>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24" aria-labelledby="controls-title">
          <h2 id="controls-title" className="max-w-[40rem] text-[1.75rem] font-semibold leading-tight sm:text-[2rem]">Você decide até onde o agente vai</h2>
          <dl className="mt-10 grid gap-x-16 gap-y-8 md:grid-cols-2">
            {CONTROLS.map((item) => (
              <div key={item.term} className="max-w-[34rem]">
                <dt className="text-base font-semibold">{item.term}</dt>
                <dd className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="border-t" aria-labelledby="rest-title">
          <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
            <h2 id="rest-title" className="text-[1.75rem] font-semibold leading-tight sm:text-[2rem]">E o resto do trabalho do time, no mesmo lugar</h2>
            <p className="mt-4 max-w-[38rem] text-base leading-relaxed text-muted-foreground">
              A esteira de IA é uma parte do SisFlow. O dia a dia do time continua aqui, com a mesma navegação do Azure DevOps e sem as voltas dele.
            </p>
            <dl className="mt-10 grid border-t sm:grid-cols-2 lg:grid-cols-4">
              {REST.map(([term, detail]) => (
                <div key={term} className="border-b py-5 sm:pr-6">
                  <dt className="text-[15px] font-semibold">{term}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t bg-card">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[1.5rem] font-semibold leading-tight">Crie o workspace e conecte a primeira máquina</h2>
              <p className="mt-2 text-[15px] text-muted-foreground">Você confirma o e-mail e já entra com um workflow pronto.</p>
            </div>
            <Button size="lg" asChild className="shrink-0 px-6"><Link to="/auth/register">Criar workspace</Link></Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
          <Logo height={18} markOnly />
          <p>Desenvolvido por <span className="font-medium text-foreground">Lucas Moreira</span></p>
        </div>
      </footer>
    </div>
  );
}

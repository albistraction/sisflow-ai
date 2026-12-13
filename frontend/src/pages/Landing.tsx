import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { CheckCircleIcon, FlowArrowIcon, GitBranchIcon, KanbanIcon, PaperPlaneRightIcon, TimerIcon } from "@phosphor-icons/react";

const Landing = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <FlowArrowIcon className="w-5 h-5 text-primary" />
            <span className="font-semibold text-foreground font-serif-display">SisFlow</span>
          </div>
          <Button size="sm" onClick={() => navigate("/auth/login")} className="gap-2">
            Entrar
          </Button>
        </div>
      </div>

      {/* Hero */}
      <section className="py-24 px-6">
        <div className="mx-auto max-w-4xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 mb-8">
              <KanbanIcon className="w-4 h-4 text-primary" />
              <span className="text-sm text-muted-foreground">Boards e sprints para startups</span>
            </div>

            <h1 className="text-4xl md:text-6xl font-bold text-foreground font-serif-display mb-6">
              Planeje. Entregue. <span className="text-primary">Sem burocracia.</span>
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-10">
              Uma alternativa enxuta a Jira e Azure DevOps, com Kanban, backlog, sprints,
              timesheet e integração GitHub/GitLab no seu próprio ambiente.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button size="lg" onClick={() => navigate("/auth/register")} className="gap-2 text-base">
                <PaperPlaneRightIcon className="w-5 h-5" />
                Criar minha conta
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate("/auth/login")} className="gap-2 text-base">
                Já tenho conta
              </Button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20 px-6 border-t border-border">
        <div className="mx-auto max-w-5xl">
          <motion.h2
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-3xl font-bold text-foreground font-serif-display text-center mb-16"
          >
            Como funciona?
          </motion.h2>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                icon: <KanbanIcon className="w-8 h-8 text-primary" />,
                title: "Visualize o fluxo",
                description: "Organize work items em um board Kanban com limites de WIP.",
              },
              {
                icon: <TimerIcon className="w-8 h-8 text-primary" />,
                title: "Planeje sprints",
                description: "Priorize o backlog, estime e acompanhe a entrega semanal.",
              },
              {
                icon: <GitBranchIcon className="w-8 h-8 text-primary" />,
                title: "Conecte o código",
                description: "Vincule pull e merge requests do GitHub ou GitLab aos itens.",
              },
            ].map((step, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.15 }}
                className="rounded-xl border border-border bg-card p-8 text-center"
              >
                <div className="flex justify-center mb-4">{step.icon}</div>
                <h3 className="text-lg font-semibold text-foreground mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 border-t border-border">
        <div className="mx-auto max-w-2xl text-center">
          <CheckCircleIcon className="w-12 h-12 text-primary mx-auto mb-6" />
          <h2 className="text-3xl font-bold text-foreground font-serif-display mb-4">
            Pronto para começar?
          </h2>
          <p className="text-muted-foreground mb-8">
            Crie seu workspace e comece com um workflow pronto em poucos minutos.
          </p>
          <Button size="lg" onClick={() => navigate("/auth/register")} className="gap-2">
            <PaperPlaneRightIcon className="w-5 h-5" />
            Começar agora
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-6 px-6 border-t border-border/40 bg-card/30">
        <p className="text-center text-xs text-muted-foreground/60">
          Desenvolvido por
          <span className="ml-2 font-serif-signature text-sm font-bold text-foreground">
            Lucas Moreira
          </span>
        </p>
      </footer>
    </div>
  );
};

export default Landing;

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BookOpenIcon, CaretLeftIcon, CaretRightIcon, ChatTextIcon, CheckCircleIcon, ClockIcon, HashIcon, TicketIcon, XIcon } from "@phosphor-icons/react";

interface Step {
  icon: React.ReactNode;
  title: string;
  description: string;
  tip?: string;
}

const clientSteps: Step[] = [
  {
    icon: <HashIcon className="h-8 w-8 text-primary" />,
    title: "Cada ticket tem um código único",
    description:
      "Quando você abre um chamado, ele recebe um número como #1001. Use esse código para referenciar seu ticket em qualquer comunicação com o suporte.",
    tip: "Guarde o número do seu ticket para acompanhamento rápido.",
  },
  {
    icon: <TicketIcon className="h-8 w-8 text-primary" />,
    title: "Acompanhe seus chamados",
    description:
      "Na lista de tickets você vê todos os seus chamados com status em tempo real: Aberto, Em andamento, Aguardando sua resposta ou Fechado.",
    tip: "Clique em qualquer linha para ver os detalhes completos do chamado.",
  },
  {
    icon: <ChatTextIcon className="h-8 w-8 text-primary" />,
    title: "Comunique-se pelo Chat",
    description:
      "Dentro de cada ticket há uma aba de Chat. Use-a para enviar mensagens ao atendente, tirar dúvidas ou fornecer informações adicionais sem precisar abrir um novo chamado.",
    tip: "Mensagens públicas são visíveis para você e para o atendente.",
  },
  {
    icon: <ClockIcon className="h-8 w-8 text-primary" />,
    title: "Respeite o SLA",
    description:
      "Cada ticket tem um prazo de resposta e resolução definido pelo SLA contratado. Você pode ver o SLA aplicado nos detalhes do ticket.",
    tip: "Responda rapidamente quando o status for 'Aguardando' para não impactar o prazo.",
  },
  {
    icon: <BookOpenIcon className="h-8 w-8 text-primary" />,
    title: "Base de Conhecimento",
    description:
      "Antes de abrir um chamado, consulte a Base de Conhecimento. Muitas dúvidas comuns já têm soluções documentadas lá.",
    tip: "Acesse pelo menu lateral em 'Base de Conhecimento'.",
  },
  {
    icon: <CheckCircleIcon className="h-8 w-8 text-success" />,
    title: "Pronto para começar!",
    description:
      "Você já sabe o essencial. Clique em 'Novo Ticket' para abrir seu primeiro chamado ou explore os tickets existentes.",
    tip: "Dúvidas? Use o chat dentro de qualquer ticket para falar com o suporte.",
  },
];

const STORAGE_KEY = "sisflow_tutorial_dismissed";

export function OnboardingTutorial({ role = "client" }: { role?: string }) {
  const [dismissed, setDismissed] = useState(() => {
    return localStorage.getItem(STORAGE_KEY) === "true";
  });
  const [step, setStep] = useState(0);

  if (dismissed || role !== "client") return null;

  const steps = clientSteps;
  const current = steps[step];
  const isLast = step === steps.length - 1;

  function dismiss() {
    localStorage.setItem(STORAGE_KEY, "true");
    setDismissed(true);
  }

  return (
    <Card className="border-primary/30 bg-primary/5 overflow-hidden">
      <CardContent className="p-0">
        {/* Progress bar */}
        <div className="h-1 bg-border/40">
          <div
            className="h-full w-full origin-left bg-primary transition-transform duration-slow ease-in-out"
            style={{ transform: `scaleX(${(step + 1) / steps.length})` }}
          />
        </div>

        <div className="p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="h-14 w-14 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                {current.icon}
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Passo {step + 1} de {steps.length}
                </p>
                <h3 className="font-semibold text-lg leading-tight">
                  {current.title}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {current.description}
                </p>
                {current.tip && (
                  <p className="text-xs text-primary/80 bg-primary/10 rounded px-2 py-1 mt-2 inline-block">
                    💡 {current.tip}
                  </p>
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={dismiss}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/40">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              onClick={dismiss}
            >
              Pular tutorial
            </Button>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setStep((s) => s - 1)}
                >
                  <CaretLeftIcon className="h-4 w-4" /> Anterior
                </Button>
              )}
              {isLast ? (
                <Button size="sm" className="gap-1.5" onClick={dismiss}>
                  <CheckCircleIcon className="h-4 w-4" /> Entendido!
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setStep((s) => s + 1)}
                >
                  Próximo <CaretRightIcon className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** Small button to re-open the tutorial */
export function TutorialReopenButton() {
  function reopen() {
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  }
  return (
    <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={reopen}>
      <BookOpenIcon className="h-4 w-4" /> Tutorial
    </Button>
  );
}

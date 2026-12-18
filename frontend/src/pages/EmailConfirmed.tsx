import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircleIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { api, translateError } from "@/lib/api";
import { Button } from "@/components/ui/button";

type State = "loading" | "success" | "error";

export default function EmailConfirmed() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const token = params.get("token");
    if (!token) {
      setMessage("O link de confirmação está incompleto.");
      setState("error");
      return;
    }
    api.confirmEmail(token)
      .then(() => setState("success"))
      .catch((error: Error) => {
        setMessage(translateError(error.message));
        setState("error");
      });
  }, [params]);

  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="w-full max-w-[400px] space-y-5" aria-live="polite">
        {state === "loading" && <CircleNotchIcon className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />}
        {state === "success" && <CheckCircleIcon className="h-8 w-8 text-success" weight="fill" aria-hidden="true" />}
        {state === "error" && <WarningCircleIcon className="h-8 w-8 text-destructive" aria-hidden="true" />}
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">
            {state === "loading" ? "Confirmando seu e-mail…" : state === "success" ? "E-mail confirmado" : "Não foi possível confirmar"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {state === "loading" ? "Isso leva um instante." : state === "success" ? "Seu workspace está pronto. Comece criando um projeto ou conectando o Azure DevOps." : `${message} Use o link do e-mail mais recente que você recebeu.`}
          </p>
        </div>
        {state === "success" && <Button onClick={() => navigate("/app", { replace: true })}>Abrir o SisFlow</Button>}
        {state === "error" && <Button variant="outline" onClick={() => navigate("/auth/login")}>Ir para o login</Button>}
      </div>
    </div>
  );
}

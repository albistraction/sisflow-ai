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
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="text-center space-y-6 max-w-sm">
        <div className="flex justify-center">
          <div className={`h-20 w-20 rounded-full flex items-center justify-center ${state === "error" ? "bg-destructive/10" : "bg-success/10"}`}>
            {state === "loading" && <CircleNotchIcon className="h-10 w-10 animate-spin text-primary" />}
            {state === "success" && <CheckCircleIcon className="h-10 w-10 text-success" />}
            {state === "error" && <WarningCircleIcon className="h-10 w-10 text-destructive" />}
          </div>
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold font-serif-display">
            {state === "loading" ? "Confirmando seu e-mail..." : state === "success" ? "Cadastro concluído!" : "Não foi possível confirmar"}
          </h1>
          <p className="text-muted-foreground text-sm">
            {state === "loading" ? "Só um instante." : state === "success" ? "Seu workspace está pronto para usar." : message}
          </p>
        </div>
        {state === "success" && <Button onClick={() => navigate("/app", { replace: true })}>Abrir o SisFlow</Button>}
        {state === "error" && <Button variant="outline" onClick={() => navigate("/auth/login")}>Voltar para entrar</Button>}
      </div>
    </div>
  );
}

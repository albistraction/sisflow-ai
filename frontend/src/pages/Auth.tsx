import { useState, useEffect } from "react";
import { Logo } from "@/components/Logo";
import { api, translateError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { BuildingsIcon, EnvelopeIcon, LockIcon, UserIcon } from "@phosphor-icons/react";
import { Link, useNavigate, useParams } from "react-router-dom";

type AuthMode = "login" | "register" | "reset";


const Auth = () => {
  const { action } = useParams<{ action: string }>();
  const initialMode: AuthMode = action === "register" ? "register" : action === "reset" ? "reset" : "login";
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const m: AuthMode = action === "register" ? "register" : action === "reset" ? "reset" : "login";
    setMode(m);
    setRegistered(false);
    setResetSent(false);
  }, [action]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.login(email, password);
      navigate("/welcome");
    } catch (err: any) {
      // NOT_FOUND means user doesn't exist on this tenant — show same message as bad credentials
      const msg = err.message === "NOT_FOUND" ? "AUTH_INVALID_CREDENTIALS" : err.message;
      toast({ title: "Erro ao entrar", description: translateError(msg), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || registered) return;
    setLoading(true);
    try {
      await api.register(fullName, organizationName, email, password);
      setRegistered(true);
    } catch (err: any) {
      toast({ title: "Erro ao criar conta", description: translateError(err.message), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.resetPassword(email);
      setResetSent(true);
    } catch (err: any) {
      toast({ title: "Erro", description: translateError(err.message), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, string> = {
    login: "Entrar no SisFlow",
    register: "Criar workspace",
    reset: "Redefinir senha",
  };
  const submitLabel: Record<AuthMode, [string, string]> = {
    login: ["Entrar", "Entrando…"],
    register: ["Criar workspace", "Criando workspace…"],
    reset: ["Enviar link", "Enviando link…"],
  };

  const onSubmit = mode === "login" ? handleLogin : mode === "register" ? handleRegister : handleReset;

  // Check email screen after registration
  if (registered) {
    return (
      <div className="min-h-svh bg-background flex items-center justify-center px-4">
        <div className="w-full max-w-[400px] space-y-6 animate-fade-up">
          <EnvelopeIcon className="h-8 w-8 text-primary" aria-hidden="true" />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">Confirme seu e-mail</h1>
            <p className="text-muted-foreground text-sm">
              Enviamos um link de confirmação para{" "}
              <span className="font-medium text-foreground">{email}</span>.
              Abra o link para ativar o workspace. Se não chegar em alguns minutos, veja a caixa de spam.
            </p>
          </div>
          <button onClick={() => navigate("/auth/login")} className="rounded-sm text-sm font-medium text-primary hover:underline">
            Voltar para o login
          </button>
        </div>
      </div>
    );
  }

  // Reset sent screen
  if (resetSent) {
    return (
      <div className="min-h-svh bg-background flex items-center justify-center px-4">
        <div className="w-full max-w-[400px] space-y-6 animate-fade-up">
          <EnvelopeIcon className="h-8 w-8 text-primary" aria-hidden="true" />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">Link enviado</h1>
            <p className="text-muted-foreground text-sm">
              Se existir uma conta com{" "}
              <span className="font-medium text-foreground">{email}</span>, o link para criar uma senha nova chega em instantes.
            </p>
          </div>
          <button onClick={() => navigate("/auth/login")} className="rounded-sm text-sm font-medium text-primary hover:underline">
            Voltar para o login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-svh bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-[400px] animate-fade-up">
        <Link to="/" className="mb-8 inline-flex rounded-sm" aria-label="SisFlow, página inicial"><Logo height={28} className="text-foreground" /></Link>
        <div className="rounded-lg border bg-card p-6 shadow-[var(--shadow-sm)] sm:p-8">
          <h1 className="mb-1 text-2xl font-semibold">
            {titles[mode]}
          </h1>
          <p className="text-muted-foreground text-sm mb-6">
            {mode === "login" && "Use o e-mail e a senha do seu workspace."}
            {mode === "register" && "Você vira o administrador. Depois convida o time e conecta uma máquina."}
            {mode === "reset" && "Enviamos um link para criar uma senha nova."}
          </p>

          <form onSubmit={onSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="organizationName">Nome da organização</Label>
                  <div className="relative">
                    <BuildingsIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input id="organizationName" type="text" placeholder="Acme Labs" value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)} className="pl-10" required />
                  </div>
                </div>
                <div className="space-y-2">
                <Label htmlFor="fullName">Nome completo</Label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="fullName" type="text" placeholder="Seu nome" value={fullName}
                    onChange={(e) => setFullName(e.target.value)} className="pl-10" required />
                </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <div className="relative">
                <EnvelopeIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input id="email" type="email" placeholder="seu@email.com" value={email}
                  onChange={(e) => setEmail(e.target.value)} className="pl-10" required />
              </div>
            </div>

            {mode !== "reset" && (
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <div className="relative">
                  <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="password" type="password" placeholder="••••••••" value={password}
                    onChange={(e) => setPassword(e.target.value)} className="pl-10" required minLength={6} />
                </div>
              </div>
            )}

            {mode === "login" && (
              <button type="button" onClick={() => navigate("/auth/reset")}
                className="-my-1 rounded-sm py-1 text-[13px] text-primary hover:underline">
                Esqueceu a senha?
              </button>
            )}

            <Button type="submit" className="w-full" disabled={loading || registered}>
              {submitLabel[mode][loading ? 1 : 0]}
            </Button>
          </form>

          <div className="mt-6 text-sm text-muted-foreground">
            {mode === "login" ? (
              <>Não tem conta?{" "}
                <button onClick={() => navigate("/auth/register")} className="rounded-sm font-medium text-primary hover:underline">
                  Criar workspace
                </button>
              </>
            ) : (
              <>Já tem conta?{" "}
                <button onClick={() => navigate("/auth/login")} className="rounded-sm font-medium text-primary hover:underline">
                  Entrar
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Auth;

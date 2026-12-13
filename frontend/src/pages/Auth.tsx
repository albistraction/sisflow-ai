import { useState, useEffect } from "react";
import { Logo } from "@/components/Logo";
import { motion } from "framer-motion";
import { api, translateError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { BuildingsIcon, EnvelopeIcon, LockIcon, UserIcon } from "@phosphor-icons/react";
import { useNavigate, useParams } from "react-router-dom";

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
    login: "Entrar",
    register: "Criar Conta",
    reset: "Redefinir Senha",
  };

  const onSubmit = mode === "login" ? handleLogin : mode === "register" ? handleRegister : handleReset;

  // Check email screen after registration
  if (registered) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center space-y-6 max-w-sm">
          <div className="flex justify-center">
            <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
              <EnvelopeIcon className="h-10 w-10 text-primary" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold font-serif-display">Confirme seu e-mail</h1>
            <p className="text-muted-foreground text-sm">
              Enviamos um link de confirmação para{" "}
              <span className="font-medium text-foreground">{email}</span>.
              Clique no link para ativar sua conta.
            </p>
          </div>
          <button onClick={() => navigate("/auth/login")} className="text-sm text-primary hover:underline">
            Voltar para o login
          </button>
        </div>
      </div>
    );
  }

  // Reset sent screen
  if (resetSent) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center space-y-6 max-w-sm">
          <div className="flex justify-center">
            <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
              <EnvelopeIcon className="h-10 w-10 text-primary" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold font-serif-display">E-mail enviado!</h1>
            <p className="text-muted-foreground text-sm">
              Verifique sua caixa de entrada em{" "}
              <span className="font-medium text-foreground">{email}</span>{" "}
              para redefinir sua senha.
            </p>
          </div>
          <button onClick={() => navigate("/auth/login")} className="text-sm text-primary hover:underline">
            Voltar para o login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md"
      >
        <div className="rounded-xl border border-border bg-card p-8">
          <Logo height={34} className="mb-6 text-foreground" />
          <h1 className="text-2xl font-bold text-foreground mb-2 font-serif-display">
            {titles[mode]}
          </h1>
          <p className="text-muted-foreground text-sm mb-6">
            {mode === "login" && "Entre na sua conta para continuar."}
            {mode === "register" && "Crie sua conta para começar."}
            {mode === "reset" && "Informe seu e-mail para redefinir a senha."}
          </p>

          <form onSubmit={onSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="organizationName">Nome da startup</Label>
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
                className="text-xs text-primary hover:underline">
                Esqueceu a senha?
              </button>
            )}

            <Button type="submit" className="w-full" disabled={loading || registered}>
              {loading ? "Carregando..." : titles[mode]}
            </Button>
          </form>

          <div className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "login" ? (
              <>Não tem conta?{" "}
                <button onClick={() => navigate("/auth/register")} className="text-primary hover:underline">
                  Criar conta
                </button>
              </>
            ) : (
              <>Já tem conta?{" "}
                <button onClick={() => navigate("/auth/login")} className="text-primary hover:underline">
                  Entrar
                </button>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default Auth;

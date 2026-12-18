import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { LockIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";

const ResetPassword = () => {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token"));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setLoading(true);
    try {
      await api.confirmResetPassword(token, password);
      toast({ title: "Senha atualizada com sucesso!" });
      navigate("/");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Erro ao atualizar senha";
      toast({ title: "Erro", description: message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background px-4">
        <div className="w-full max-w-[400px] space-y-3">
          <h1 className="text-2xl font-semibold">Este link não vale mais</h1>
          <p className="text-sm text-muted-foreground">Links de redefinição expiram e só funcionam uma vez. Peça um novo e use o mais recente.</p>
          <a href="/auth/reset" className="inline-block rounded-sm text-sm font-medium text-primary hover:underline">Pedir um link novo</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-svh bg-background flex items-center justify-center px-4">
<div className="w-full max-w-[400px] animate-fade-up">
        <div className="rounded-lg border bg-card p-6 shadow-[var(--shadow-sm)] sm:p-8">
          <h1 className="mb-1 text-2xl font-semibold">Criar senha nova</h1>
          <p className="text-muted-foreground text-sm mb-6">Use pelo menos 6 caracteres. Depois você entra com ela.</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password" className="text-foreground">Nova senha</Label>
              <div className="relative">
                <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10 bg-background border-border"
                  required
                  minLength={6}
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Salvando senha…" : "Salvar nova senha"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;

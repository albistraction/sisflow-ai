import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";

const NotFound = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="w-full max-w-[440px] space-y-6">
        <Link to="/" className="inline-flex rounded-sm" aria-label="SisFlow, página inicial"><Logo height={26} className="text-foreground" /></Link>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Esta página não existe</h1>
          <p className="text-sm text-muted-foreground">
            Nada responde em <code className="sf-code break-all text-foreground">{pathname}</code>. Se veio de um link antigo,
            o item pode ter mudado de projeto: procure pelo código dele com Ctrl + K dentro do app.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link to="/app">Ir para o início</Link></Button>
          <Button variant="outline" onClick={() => navigate(-1)}>Voltar</Button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;

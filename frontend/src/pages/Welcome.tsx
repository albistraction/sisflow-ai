import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { CheckCircleIcon } from "@phosphor-icons/react";

const Welcome = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-sm"
      >
        <div className="rounded-xl border border-border bg-card p-8 text-center space-y-6">
          <div className="flex justify-center">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <CheckCircleIcon className="w-8 h-8 text-primary" />
            </div>
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground font-serif-display">Bem-vindo!</h1>
            <p className="text-muted-foreground text-sm mt-2">Login realizado com sucesso.</p>
          </div>
          <Button onClick={() => navigate("/app")} className="w-full">
            Entrar no sistema
          </Button>
        </div>
      </motion.div>
    </div>
  );
};

export default Welcome;

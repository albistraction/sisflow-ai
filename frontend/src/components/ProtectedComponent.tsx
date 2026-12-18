import { ReactNode, useEffect, useState, useCallback, useRef } from 'react';
import { useRole } from '@/hooks/useRole';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/Logo';
import { ClockIcon, GameControllerIcon } from "@phosphor-icons/react";

interface ProtectedComponentProps {
  children: ReactNode;
  requiredRole?: string;
  requiredRoles?: string[];
  minHierarchyLevel?: number;
  fallback?: ReactNode;
}

/**
 * Functional Snake Game Component
 */
function SnakeGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [gameStarted, setGameStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const gameLoopRef = useRef<ReturnType<typeof setInterval>>();
  
  const GRID_SIZE = 20;
  const CANVAS_SIZE = 300;
  
  const [snake, setSnake] = useState([{ x: 10, y: 10 }]);
  const [food, setFood] = useState({ x: 15, y: 15 });
  const [direction, setDirection] = useState({ x: 0, y: 0 });

  const generateFood = useCallback(() => {
    const x = Math.floor(Math.random() * (CANVAS_SIZE / GRID_SIZE));
    const y = Math.floor(Math.random() * (CANVAS_SIZE / GRID_SIZE));
    return { x, y };
  }, []);

  const resetGame = useCallback(() => {
    setSnake([{ x: 10, y: 10 }]);
    setFood(generateFood());
    setDirection({ x: 0, y: 0 });
    setScore(0);
    setGameOver(false);
  }, [generateFood]);

  const startGame = useCallback(() => {
    setGameStarted(true);
    resetGame();
    setDirection({ x: 1, y: 0 });
  }, [resetGame]);

  const gameLoop = useCallback(() => {
    if (!gameStarted || gameOver) return;

    setSnake(currentSnake => {
      const newSnake = [...currentSnake];
      const head = { ...newSnake[0] };
      
      head.x += direction.x;
      head.y += direction.y;

      // Check wall collision
      if (head.x < 0 || head.x >= CANVAS_SIZE / GRID_SIZE || 
          head.y < 0 || head.y >= CANVAS_SIZE / GRID_SIZE) {
        setGameOver(true);
        return currentSnake;
      }

      // Check self collision
      if (newSnake.some(segment => segment.x === head.x && segment.y === head.y)) {
        setGameOver(true);
        return currentSnake;
      }

      newSnake.unshift(head);

      // Check food collision
      if (head.x === food.x && head.y === food.y) {
        setScore(s => s + 10);
        setFood(generateFood());
      } else {
        newSnake.pop();
      }

      return newSnake;
    });
  }, [direction, food, gameStarted, gameOver, generateFood]);

  useEffect(() => {
    if (gameStarted && !gameOver) {
      gameLoopRef.current = setInterval(gameLoop, 150);
      return () => {
        if (gameLoopRef.current) clearInterval(gameLoopRef.current);
      };
    }
  }, [gameLoop, gameStarted, gameOver]);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      
      if (!gameStarted && e.code === 'Space') {
        e.preventDefault();
        startGame();
        return;
      }

      if (gameOver && e.code === 'Space') {
        e.preventDefault();
        startGame();
        return;
      }

      if (!gameStarted || gameOver) return;

      switch (e.key) {
        case 'ArrowUp':
          if (direction.y === 0) setDirection({ x: 0, y: -1 });
          break;
        case 'ArrowDown':
          if (direction.y === 0) setDirection({ x: 0, y: 1 });
          break;
        case 'ArrowLeft':
          if (direction.x === 0) setDirection({ x: -1, y: 0 });
          break;
        case 'ArrowRight':
          if (direction.x === 0) setDirection({ x: 1, y: 0 });
          break;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [direction, gameStarted, gameOver, startGame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Draw snake
    ctx.fillStyle = '#22c55e';
    snake.forEach((segment, index) => {
      if (index === 0) {
        // Head
        ctx.fillStyle = '#16a34a';
      } else {
        ctx.fillStyle = '#22c55e';
      }
      ctx.fillRect(segment.x * GRID_SIZE, segment.y * GRID_SIZE, GRID_SIZE - 2, GRID_SIZE - 2);
    });

    // Draw food
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(food.x * GRID_SIZE, food.y * GRID_SIZE, GRID_SIZE - 2, GRID_SIZE - 2);
  }, [snake, food]);

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="text-center">
        <CardTitle className="flex items-center justify-center gap-2">
          <GameControllerIcon className="h-5 w-5" />
          Jogo da Cobrinha
        </CardTitle>
      </CardHeader>
      <CardContent className="text-center space-y-4">
        <div className="flex flex-col items-center justify-center rounded-md bg-[#15202B] p-4">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            className="max-w-full rounded border border-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            tabIndex={0}
            onClick={() => {
              if (!gameStarted) {
                startGame();
              }
            }}
          />
          <div className="mt-2 text-sm tabular-nums text-white/80">
            Pontuação: {score}
          </div>
        </div>
        
        {!gameStarted && (
          <div className="space-y-2">
            <p className="text-sm">Pressione <kbd className="px-2 py-1 bg-muted rounded text-xs">ESPAÇO</kbd> para começar</p>
            <p className="text-xs text-muted-foreground">Use as setas ↑↓←→ para mover</p>
            <button
              onClick={startGame}
              className="mt-2 px-3 py-1 text-xs bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
            >
              Começar Jogo
            </button>
          </div>
        )}
        
        {gameOver && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-destructive">Fim de jogo</p>
            <p className="text-xs">Pressione <kbd className="px-2 py-1 bg-muted rounded text-xs">ESPAÇO</kbd> para jogar novamente</p>
            <button
              onClick={startGame}
              className="mt-2 px-3 py-1 text-xs bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
            >
              Jogar Novamente
            </button>
          </div>
        )}
        
      </CardContent>
    </Card>
  );
}

/**
 * Shown to people whose account exists but has no role yet. It says what is happening, who unblocks it,
 * and offers the snake game only if they choose to play.
 */
function UnauthorizedScreen() {
  const [playing, setPlaying] = useState(false);

  const handleLogout = () => {
    void api.logout().finally(() => { window.location.href = "/"; });
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md animate-fade-in space-y-8">
        <Logo height={28} className="text-foreground" />
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold">Seu acesso aguarda aprovação</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Sua conta foi criada. Um administrador do workspace precisa dar a você um papel antes que boards, itens e
            runs apareçam. Assim que isso acontecer, você recebe um aviso e esta tela abre o SisFlow.
          </p>
        </div>
        <div className="flex items-start gap-3 rounded-lg border bg-card p-4 text-sm">
          <ClockIcon className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <p><span className="font-medium">Aguardando um administrador.</span>{" "}
            <span className="text-muted-foreground">Se demorar, fale com quem convidou você para o workspace.</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={handleLogout}>Sair da conta</Button>
          {!playing && (
            <Button variant="ghost" onClick={() => setPlaying(true)} className="gap-2">
              <GameControllerIcon className="h-4 w-4" aria-hidden="true" />Jogar enquanto espera
            </Button>
          )}
        </div>
        {playing && <SnakeGame />}
      </div>
    </div>
  );
}

/**
 * Component that conditionally renders children based on user roles/permissions.
 * Shows unauthorized screen if user has no roles.
 */
export function ProtectedComponent({
  children,
  requiredRole,
  requiredRoles,
  minHierarchyLevel,
  fallback = null,
}: ProtectedComponentProps) {
  const { userRoles, getHighestRoleLevel, loading, error } = useRole();
  const [hasAccess, setHasAccess] = useState(false);

  useEffect(() => {
    if (loading) {
      setHasAccess(false);
      return;
    }

    let access = false;

    // If no roles are loaded, deny access completely
    if (userRoles.length === 0) {
      access = false;
    }
    // Check minimum hierarchy level
    else if (minHierarchyLevel !== undefined) {
      const userLevel = getHighestRoleLevel();
      access = userLevel >= minHierarchyLevel;
    }
    // Check specific role
    else if (requiredRole) {
      access = userRoles.some(role => role.code === requiredRole && role.isActive);
    }
    // Check any of the required roles
    else if (requiredRoles && requiredRoles.length > 0) {
      access = userRoles.some(role => 
        requiredRoles.includes(role.code) && role.isActive
      );
    }
    // If no specific requirements, allow access (but only if user has roles)
    else {
      access = userRoles.length > 0;
    }

    setHasAccess(access);
  }, [userRoles, getHighestRoleLevel, loading, requiredRole, requiredRoles, minHierarchyLevel]);

  if (loading) {
    return null;
  }

  // Query errored — apiFetch already handles 401 redirect; show nothing while that happens
  if (error) {
    return null;
  }

  // Confirmed: user has no roles assigned yet
  if (userRoles.length === 0) {
    return <UnauthorizedScreen />;
  }

  if (!hasAccess) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}

// Convenience components for common role checks
export function AdminOnly({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  return (
    <ProtectedComponent minHierarchyLevel={3} fallback={fallback}>
      {children}
    </ProtectedComponent>
  );
}

export function ModeratorOrAbove({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  return (
    <ProtectedComponent minHierarchyLevel={2} fallback={fallback}>
      {children}
    </ProtectedComponent>
  );
}

export function DeveloperOrAbove({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  return (
    <ProtectedComponent minHierarchyLevel={1} fallback={fallback}>
      {children}
    </ProtectedComponent>
  );
}

import { ReactNode, useEffect, useState, useCallback, useRef } from 'react';
import { useRole } from '@/hooks/useRole';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ClockIcon, GameControllerIcon, ShieldIcon } from "@phosphor-icons/react";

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
        <div className="bg-gray-900 rounded-lg p-4 flex flex-col items-center justify-center">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            className="border border-gray-700 rounded focus:outline-none focus:ring-2 focus:ring-primary"
            tabIndex={0}
            onClick={() => {
              if (!gameStarted) {
                startGame();
              }
            }}
          />
          <div className="mt-2 text-white text-sm">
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
            <p className="text-sm text-red-500 font-medium">Game Over!</p>
            <p className="text-xs">Pressione <kbd className="px-2 py-1 bg-muted rounded text-xs">ESPAÇO</kbd> para jogar novamente</p>
            <button
              onClick={startGame}
              className="mt-2 px-3 py-1 text-xs bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
            >
              Jogar Novamente
            </button>
          </div>
        )}
        
        <p className="text-sm text-muted-foreground">
          Enquanto aguarda a autorização, divirta-se com o jogo!
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Animated floating particles background
 */
function FloatingParticles() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {[...Array(20)].map((_, i) => (
        <div
          key={i}
          className="absolute w-2 h-2 bg-primary/20 rounded-full animate-float"
          style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
            animationDelay: `${Math.random() * 5}s`,
            animationDuration: `${3 + Math.random() * 4}s`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Unauthorized Access Screen with Super Cool Animations
 */
function UnauthorizedScreen() {
  const [showSparkles, setShowSparkles] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setShowSparkles(prev => !prev);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = () => {
    void api.logout().finally(() => { window.location.href = "/"; });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5 flex items-center justify-center p-4 relative overflow-hidden">
      <FloatingParticles />
      
      {/* Animated background glow */}
      <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-secondary/5 animate-pulse" />
      
      <div className="max-w-2xl mx-auto text-center space-y-8 relative z-10">
        {/* Main content with entrance animation */}
        <div className="space-y-6 animate-in slide-in-from-bottom-8 duration-1000">
          {/* Icon with pulsing animation */}
          <div className="relative mx-auto w-20 h-20">
            <div className="absolute inset-0 bg-orange-100 rounded-full animate-ping opacity-75" />
            <div className="relative w-20 h-20 bg-gradient-to-br from-orange-100 to-orange-200 rounded-full flex items-center justify-center shadow-lg">
              <ClockIcon className="h-10 w-10 text-orange-600 animate-pulse" />
            </div>
            {showSparkles && (
              <>
                <div className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full animate-bounce opacity-60" />
                <div className="absolute -bottom-1 -left-1 w-2 h-2 bg-secondary rounded-full animate-bounce opacity-60" style={{ animationDelay: '0.5s' }} />
              </>
            )}
          </div>

          {/* Title with gradient text and typing animation */}
          <div className="space-y-4">
            <h1 className="text-4xl md:text-5xl font-bold bg-gradient-to-r from-foreground via-primary to-foreground bg-clip-text text-transparent animate-in slide-in-from-left-8 duration-1000 delay-300">
              Aguardando Autorização
            </h1>
            <div className="relative">
              <p className="text-lg md:text-xl text-muted-foreground max-w-md mx-auto animate-in slide-in-from-right-8 duration-1000 delay-500">
                Sua conta foi criada com sucesso!
              </p>
              <p className="text-base text-muted-foreground/80 mt-2 animate-in fade-in duration-1000 delay-700">
                Aguarde um administrador autorizar seu acesso ao sistema.
              </p>
            </div>
          </div>

          {/* Status card with shimmer effect */}
          <div className="relative animate-in slide-in-from-bottom-4 duration-1000 delay-1000">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/10 to-transparent animate-shimmer" />
            <div className="relative flex items-center justify-center gap-3 text-sm bg-gradient-to-r from-muted/50 to-muted/30 backdrop-blur-sm rounded-xl p-4 border border-border/50 shadow-lg">
              <ShieldIcon className="h-5 w-5 text-primary animate-pulse" />
              <span className="font-medium">Aguardando aprovação</span>
              <div className="flex space-x-1">
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse" />
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }} />
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }} />
              </div>
            </div>
          </div>
        </div>

        {/* Game section with slide-up animation */}
        <div className="animate-in slide-in-from-bottom-8 duration-1000 delay-1200">
          <SnakeGame />
        </div>

        {/* Footer with fade-in animation */}
        <div className="text-xs text-muted-foreground/60 animate-in fade-in duration-1000 delay-1500 space-y-2">
          <p className="flex items-center justify-center gap-2">
            <div className="w-1 h-1 bg-primary rounded-full animate-pulse" />
            Você será notificado quando o acesso for liberado
            <div className="w-1 h-1 bg-primary rounded-full animate-pulse" />
          </p>
          <p>Precisa de ajuda? Entre em contato com o administrador do sistema.</p>
        </div>

        {/* Logout button */}
        <div className="animate-in fade-in duration-1000 delay-1700">
          <button
            onClick={handleLogout}
            className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors border border-border/50 rounded-lg hover:bg-muted/50"
          >
            Sair da conta
          </button>
        </div>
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

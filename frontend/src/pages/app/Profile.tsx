import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, uploadFile } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { CameraIcon, CircleNotchIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";

export default function Profile() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(undefined);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);

  const { data, isLoading } = useQuery({ queryKey: ["me"], queryFn: api.getMe });

  // Auto-sync on first load if profile is missing or name is empty
  const syncMutation = useMutation({
    mutationFn: () => api.syncProfile({ name: undefined, avatarUrl: undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });

  useEffect(() => {
    if (data) {
      setName(data.name ?? "");
      setAvatarUrl(data.avatarUrl);
      setAvatarPreview(data.avatarUrl);
    } else if (!isLoading) {
      // Profile doesn't exist yet — auto-sync silently
      syncMutation.mutate();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.id, isLoading]);

  const saveMutation = useMutation({
    mutationFn: () => api.updateProfile({ name, avatarUrl }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast({ title: "Perfil atualizado!" });
    },
    onError: (e: Error) => toast({ title: "Erro ao salvar", description: e.message, variant: "destructive" }),
  });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(false);
    setIsUploading(true);
    try {
      const url = await uploadFile(file, "avatars");
      setAvatarUrl(url);
      setAvatarPreview(url);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Erro ao fazer upload";
      toast({ title: "Erro no upload", description: message, variant: "destructive" });
      setUploadError(true);
    } finally {
      setIsUploading(false);
    }
  }

  const displayAvatar = avatarPreview;
  const initials = (name || data?.name || "?")[0]?.toUpperCase();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground gap-2">
        <CircleNotchIcon className="h-4 w-4 animate-spin" /> Carregando...
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div>
        <p className="text-sm text-muted-foreground mb-1">Conta</p>
        <h1 className="text-4xl font-bold font-serif-display">Perfil</h1>
      </div>

      <Card className="border-border/60 bg-card/50">
        <CardContent className="p-6 space-y-6">
          {/* Avatar */}
          <div className="flex items-center gap-5">
            <div className="relative shrink-0">
              <Avatar className="h-20 w-20">
                <AvatarImage src={displayAvatar} />
                <AvatarFallback className="text-2xl font-serif-display bg-secondary">{initials}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary flex items-center justify-center hover:bg-primary/80 transition-colors"
              >
                {isUploading ? <CircleNotchIcon className="h-3.5 w-3.5 text-primary-foreground animate-spin" /> : <CameraIcon className="h-3.5 w-3.5 text-primary-foreground" />}
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </div>
            <div>
              <p className="font-semibold font-serif-display text-lg">{data?.name ?? "—"}</p>
              {data?.role && <Badge variant="outline" className="mt-1 capitalize">{data.role}</Badge>}
              {data?.createdAt && (
                <p className="text-xs text-muted-foreground mt-1">
                  Membro desde {new Date(data.createdAt).toLocaleDateString("pt-BR")}
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-0.5">PNG, JPG até 2MB</p>
            </div>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Nome</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome completo"
            />
          </div>

          {/* Save */}
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || isUploading || uploadError || !name.trim()}
            className="w-full"
          >
            {saveMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar alterações"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

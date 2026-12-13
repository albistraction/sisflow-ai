import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, AgentGroup } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CircleNotchIcon, PencilSimpleIcon, PlusIcon, TrashIcon, UserMinusIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";

export default function Groups() {
  const qc = useQueryClient();
  const { toast } = useToast();

  // Create dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");

  // Edit dialog
  const [editOpen, setEditOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AgentGroup | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  // Delete dialog
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState<AgentGroup | null>(null);

  // Members dialog
  const [membersOpen, setMembersOpen] = useState(false);
  const [membersGroup, setMembersGroup] = useState<AgentGroup | null>(null);
  const [addUserId, setAddUserId] = useState("");

  const { data, isLoading } = useQuery({ queryKey: ["agent-groups"], queryFn: api.listAgentGroups });

  const createMutation = useMutation({
    mutationFn: api.createAgentGroup,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-groups"] });
      toast({ title: "Grupo criado!" });
      setCreateOpen(false);
      setCreateName("");
      setCreateDesc("");
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, name, description }: { id: string; name: string; description?: string }) =>
      api.updateAgentGroup(id, { name, description }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-groups"] });
      toast({ title: "Grupo atualizado!" });
      setEditOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAgentGroup(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-groups"] });
      toast({ title: "Grupo removido!" });
      setDeleteOpen(false);
      setDeletingGroup(null);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ groupId, userId }: { groupId: string; userId: string }) =>
      api.addGroupMember(groupId, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-groups"] });
      toast({ title: "Membro adicionado!" });
      setAddUserId("");
      // Refresh membersGroup from updated data
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const removeMemberMutation = useMutation({
    mutationFn: ({ groupId, userId }: { groupId: string; userId: string }) =>
      api.removeGroupMember(groupId, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-groups"] });
      toast({ title: "Membro removido!" });
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const handleEdit = (group: AgentGroup) => {
    setEditingGroup(group);
    setEditName(group.name);
    setEditDesc(group.description ?? "");
    setEditOpen(true);
  };

  const handleDelete = (group: AgentGroup) => {
    setDeletingGroup(group);
    setDeleteOpen(true);
  };

  const handleManageMembers = (group: AgentGroup) => {
    setMembersGroup(group);
    setAddUserId("");
    setMembersOpen(true);
  };

  // Keep membersGroup in sync with latest data
  const currentMembersGroup = membersGroup
    ? (data?.find((g) => g.id === membersGroup.id) ?? membersGroup)
    : null;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Gerenciamento de equipes</p>
          <h1 className="text-4xl font-bold font-serif-display">Grupos</h1>
        </div>
        <Button className="gap-2" onClick={() => setCreateOpen(true)}>
          <PlusIcon className="h-4 w-4" /> Novo Grupo
        </Button>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Nome</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Descrição</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Membros</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Criado em</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[160px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
                </TableCell>
              </TableRow>
            )}
            {data?.map((group) => (
              <TableRow key={group.id} className="border-border/40 hover:bg-secondary/30">
                <TableCell className="font-medium">{group.name}</TableCell>
                <TableCell className="text-muted-foreground">{group.description || "—"}</TableCell>
                <TableCell>
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30">
                    {group.members.length}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {group.createdAt ? new Date(group.createdAt).toLocaleDateString("pt-BR") : "—"}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleManageMembers(group)} title="Gerenciar Membros">
                      <UsersThreeIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(group)} title="Editar">
                      <PencilSimpleIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleDelete(group)} title="Excluir">
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <UsersThreeIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhum grupo ainda.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="border-border/60 max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">Novo Grupo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input value={createName} onChange={(e) => setCreateName(e.target.value)} placeholder="Nome do grupo" />
            </div>
            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Input value={createDesc} onChange={(e) => setCreateDesc(e.target.value)} placeholder="Descrição opcional" />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => createMutation.mutate({ name: createName, description: createDesc || undefined })}
              disabled={!createName.trim() || createMutation.isPending}
            >
              {createMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="border-border/60 max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">Editar Grupo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Nome do grupo" />
            </div>
            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="Descrição opcional" />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => editingGroup && updateMutation.mutate({ id: editingGroup.id, name: editName, description: editDesc || undefined })}
              disabled={!editName.trim() || updateMutation.isPending}
            >
              {updateMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-border/60 max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">Excluir Grupo</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Tem certeza que deseja excluir o grupo <span className="font-medium text-foreground">"{deletingGroup?.name}"</span>? Esta ação não pode ser desfeita.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancelar</Button>
            <Button
              variant="destructive"
              onClick={() => deletingGroup && deleteMutation.mutate(deletingGroup.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Excluindo...</> : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Members Dialog */}
      <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
        <DialogContent className="border-border/60 max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">
              Gerenciar Membros — {currentMembersGroup?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              {currentMembersGroup && currentMembersGroup.members.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">Nenhum membro neste grupo.</p>
              )}
              {currentMembersGroup?.members.map((member) => (
                <div key={member.id} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{member.name || member.id}</p>
                    {member.role && (
                      <Badge variant="outline" className="text-xs mt-0.5">{member.role}</Badge>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => currentMembersGroup && removeMemberMutation.mutate({ groupId: currentMembersGroup.id, userId: member.id })}
                    disabled={removeMemberMutation.isPending}
                  >
                    <UserMinusIcon className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2 border-t border-border/60">
              <Input
                value={addUserId}
                onChange={(e) => setAddUserId(e.target.value)}
                placeholder="ID do usuário (UUID)"
                className="flex-1"
              />
              <Button
                onClick={() => currentMembersGroup && addMemberMutation.mutate({ groupId: currentMembersGroup.id, userId: addUserId.trim() })}
                disabled={!addUserId.trim() || addMemberMutation.isPending}
              >
                {addMemberMutation.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : "Adicionar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useState, useEffect } from "react";
import { GearIcon, PencilSimpleIcon, PlusIcon, ShieldIcon, TrashIcon, UsersIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { api, Permission, RoleEntity, CreatePermissionRequest, UpdatePermissionRequest, CreateRoleRequest, UpdateRoleRequest } from "@/lib/api";

export default function PermissionsManagement() {
  const { toast } = useToast();
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [roles, setRoles] = useState<RoleEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState<RoleEntity | null>(null);
  const [rolePermissions, setRolePermissions] = useState<Permission[]>([]);

  // Permission form state
  const [permissionDialog, setPermissionDialog] = useState(false);
  const [editingPermission, setEditingPermission] = useState<Permission | null>(null);
  const [permissionForm, setPermissionForm] = useState<CreatePermissionRequest>({
    code: "",
    name: "",
    description: "",
    category: "",
  });

  // Role form state
  const [roleDialog, setRoleDialog] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleEntity | null>(null);
  const [roleForm, setRoleForm] = useState<CreateRoleRequest>({
    code: "",
    name: "",
    description: "",
    hierarchyLevel: 0,
  });

  const categories = [
    "ticket", "customer", "user", "role", "permission", "project", "system", 
    "knowledge", "sla", "audit", "report", "admin"
  ];

  const hierarchyLevels = [
    { value: 0, label: "Cliente (0)" },
    { value: 1, label: "Desenvolvedor (1)" },
    { value: 2, label: "Moderador (2)" },
    { value: 3, label: "Admin Tenant (3)" },
    { value: 4, label: "Admin Sistema (4)" },
  ];

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [permissionsData, rolesData] = await Promise.all([
        api.listPermissions(),
        api.listRoles(),
      ]);
      setPermissions(permissionsData);
      setRoles(rolesData);
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao carregar dados: " + (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const loadRolePermissions = async (roleId: string) => {
    try {
      const data = await api.getRolePermissions(roleId);
      setRolePermissions(data);
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao carregar permissões da role: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  // Permission handlers
  const handleCreatePermission = async () => {
    try {
      await api.createPermission(permissionForm);
      toast({
        title: "Sucesso",
        description: "Permissão criada com sucesso!",
      });
      setPermissionDialog(false);
      resetPermissionForm();
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao criar permissão: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  const handleUpdatePermission = async () => {
    if (!editingPermission) return;
    try {
      await api.updatePermission(editingPermission.id, {
        name: permissionForm.name,
        description: permissionForm.description,
        category: permissionForm.category,
      });
      toast({
        title: "Sucesso",
        description: "Permissão atualizada com sucesso!",
      });
      setPermissionDialog(false);
      resetPermissionForm();
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao atualizar permissão: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  const handleDeletePermission = async (permission: Permission) => {
    if (!confirm(`Tem certeza que deseja excluir a permissão "${permission.name}"?`)) return;
    try {
      await api.deletePermission(permission.id);
      toast({
        title: "Sucesso",
        description: "Permissão excluída com sucesso!",
      });
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir permissão: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  // Role handlers
  const handleCreateRole = async () => {
    try {
      await api.createRole(roleForm);
      toast({
        title: "Sucesso",
        description: "Role criada com sucesso!",
      });
      setRoleDialog(false);
      resetRoleForm();
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao criar role: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  const handleUpdateRole = async () => {
    if (!editingRole) return;
    try {
      await api.updateRole(editingRole.id, {
        name: roleForm.name,
        description: roleForm.description,
        hierarchyLevel: roleForm.hierarchyLevel,
      });
      toast({
        title: "Sucesso",
        description: "Role atualizada com sucesso!",
      });
      setRoleDialog(false);
      resetRoleForm();
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao atualizar role: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  const handleDeleteRole = async (role: RoleEntity) => {
    if (!confirm(`Tem certeza que deseja excluir a role "${role.name}"?`)) return;
    try {
      await api.deleteRole(role.id);
      toast({
        title: "Sucesso",
        description: "Role excluída com sucesso!",
      });
      loadData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir role: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  // Permission assignment handlers
  const handleTogglePermission = async (permission: Permission, granted: boolean) => {
    if (!selectedRole) return;
    try {
      if (granted) {
        await api.grantPermissionToRole(selectedRole.id, permission.id);
        toast({
          title: "Sucesso",
          description: `Permissão "${permission.name}" concedida à role "${selectedRole.name}"!`,
        });
      } else {
        await api.revokePermissionFromRole(selectedRole.id, permission.id);
        toast({
          title: "Sucesso",
          description: `Permissão "${permission.name}" removida da role "${selectedRole.name}"!`,
        });
      }
      loadRolePermissions(selectedRole.id);
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao alterar permissão: " + (error as Error).message,
        variant: "destructive",
      });
    }
  };

  const resetPermissionForm = () => {
    setPermissionForm({
      code: "",
      name: "",
      description: "",
      category: "",
    });
    setEditingPermission(null);
  };

  const resetRoleForm = () => {
    setRoleForm({
      code: "",
      name: "",
      description: "",
      hierarchyLevel: 0,
    });
    setEditingRole(null);
  };

  const openEditPermission = (permission: Permission) => {
    setEditingPermission(permission);
    setPermissionForm({
      code: permission.code,
      name: permission.name,
      description: permission.description || "",
      category: permission.category || "",
    });
    setPermissionDialog(true);
  };

  const openEditRole = (role: RoleEntity) => {
    setEditingRole(role);
    setRoleForm({
      code: role.code,
      name: role.name,
      description: role.description || "",
      hierarchyLevel: role.hierarchyLevel,
    });
    setRoleDialog(true);
  };

  const selectRole = (role: RoleEntity) => {
    setSelectedRole(role);
    loadRolePermissions(role.id);
  };

  const groupedPermissions = permissions.reduce((acc, permission) => {
    const category = permission.category || "outros";
    if (!acc[category]) acc[category] = [];
    acc[category].push(permission);
    return acc;
  }, {} as Record<string, Permission[]>);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Gerenciamento de Permissões</h1>
          <p className="text-muted-foreground">
            Gerencie permissões, roles e suas associações
          </p>
        </div>
      </div>

      <Tabs defaultValue="permissions" className="space-y-4">
        <TabsList>
          <TabsTrigger value="permissions" className="flex items-center gap-2">
            <ShieldIcon className="h-4 w-4" />
            Permissões
          </TabsTrigger>
          <TabsTrigger value="roles" className="flex items-center gap-2">
            <UsersIcon className="h-4 w-4" />
            Roles
          </TabsTrigger>
          <TabsTrigger value="assignments" className="flex items-center gap-2">
            <GearIcon className="h-4 w-4" />
            Atribuições
          </TabsTrigger>
        </TabsList>

        <TabsContent value="permissions" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-semibold">Permissões ({permissions.length})</h2>
            <Dialog open={permissionDialog} onOpenChange={setPermissionDialog}>
              <DialogTrigger asChild>
                <Button onClick={resetPermissionForm}>
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Nova Permissão
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingPermission ? "Editar Permissão" : "Nova Permissão"}
                  </DialogTitle>
                  <DialogDescription>
                    {editingPermission 
                      ? "Edite os dados da permissão" 
                      : "Crie uma nova permissão no sistema"
                    }
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="code">Código</Label>
                    <Input
                      id="code"
                      value={permissionForm.code}
                      onChange={(e) => setPermissionForm({ ...permissionForm, code: e.target.value })}
                      placeholder="ex: ticket:create"
                      disabled={!!editingPermission}
                    />
                  </div>
                  <div>
                    <Label htmlFor="name">Nome</Label>
                    <Input
                      id="name"
                      value={permissionForm.name}
                      onChange={(e) => setPermissionForm({ ...permissionForm, name: e.target.value })}
                      placeholder="ex: Criar Tickets"
                    />
                  </div>
                  <div>
                    <Label htmlFor="category">Categoria</Label>
                    <Select
                      value={permissionForm.category}
                      onValueChange={(value) => setPermissionForm({ ...permissionForm, category: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione uma categoria" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((category) => (
                          <SelectItem key={category} value={category}>
                            {category}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="description">Descrição</Label>
                    <Textarea
                      id="description"
                      value={permissionForm.description}
                      onChange={(e) => setPermissionForm({ ...permissionForm, description: e.target.value })}
                      placeholder="Descreva o que esta permissão permite fazer"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setPermissionDialog(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={editingPermission ? handleUpdatePermission : handleCreatePermission}>
                    {editingPermission ? "Salvar" : "Criar"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <div className="space-y-4">
            {Object.entries(groupedPermissions).map(([category, categoryPermissions]) => (
              <Card key={category}>
                <CardHeader>
                  <CardTitle className="text-lg capitalize">{category}</CardTitle>
                  <CardDescription>
                    {categoryPermissions.length} permissão(ões)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {categoryPermissions.map((permission) => (
                      <div key={permission.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary">{permission.code}</Badge>
                            <span className="font-medium">{permission.name}</span>
                          </div>
                          {permission.description && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {permission.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditPermission(permission)}
                          >
                            <PencilSimpleIcon className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeletePermission(permission)}
                          >
                            <TrashIcon className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="roles" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-semibold">Roles ({roles.length})</h2>
            <Dialog open={roleDialog} onOpenChange={setRoleDialog}>
              <DialogTrigger asChild>
                <Button onClick={resetRoleForm}>
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Nova Role
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingRole ? "Editar Role" : "Nova Role"}
                  </DialogTitle>
                  <DialogDescription>
                    {editingRole 
                      ? "Edite os dados da role" 
                      : "Crie uma nova role no sistema"
                    }
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="roleCode">Código</Label>
                    <Input
                      id="roleCode"
                      value={roleForm.code}
                      onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                      placeholder="ex: admin"
                      disabled={!!editingRole}
                    />
                  </div>
                  <div>
                    <Label htmlFor="roleName">Nome</Label>
                    <Input
                      id="roleName"
                      value={roleForm.name}
                      onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                      placeholder="ex: Administrador"
                    />
                  </div>
                  <div>
                    <Label htmlFor="hierarchyLevel">Nível de Hierarquia</Label>
                    <Select
                      value={roleForm.hierarchyLevel.toString()}
                      onValueChange={(value) => setRoleForm({ ...roleForm, hierarchyLevel: parseInt(value) })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione o nível" />
                      </SelectTrigger>
                      <SelectContent>
                        {hierarchyLevels.map((level) => (
                          <SelectItem key={level.value} value={level.value.toString()}>
                            {level.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="roleDescription">Descrição</Label>
                    <Textarea
                      id="roleDescription"
                      value={roleForm.description}
                      onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                      placeholder="Descreva as responsabilidades desta role"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setRoleDialog(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={editingRole ? handleUpdateRole : handleCreateRole}>
                    {editingRole ? "Salvar" : "Criar"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid gap-4">
            {roles.map((role) => (
              <Card key={role.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Badge variant="outline">{role.code}</Badge>
                        {role.name}
                      </CardTitle>
                      <CardDescription>
                        Nível {role.hierarchyLevel} • {role.description}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditRole(role)}
                      >
                        <PencilSimpleIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteRole(role)}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="assignments" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Roles</CardTitle>
                <CardDescription>
                  Selecione uma role para gerenciar suas permissões
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {roles.map((role) => (
                    <div
                      key={role.id}
                      className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                        selectedRole?.id === role.id
                          ? "bg-primary/10 border-primary"
                          : "hover:bg-muted/50"
                      }`}
                      onClick={() => selectRole(role)}
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{role.code}</Badge>
                        <span className="font-medium">{role.name}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        Nível {role.hierarchyLevel}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>
                  Permissões {selectedRole && `- ${selectedRole.name}`}
                </CardTitle>
                <CardDescription>
                  {selectedRole
                    ? "Marque as permissões que esta role deve ter"
                    : "Selecione uma role para ver suas permissões"
                  }
                </CardDescription>
              </CardHeader>
              <CardContent>
                {selectedRole ? (
                  <div className="space-y-4">
                    {Object.entries(groupedPermissions).map(([category, categoryPermissions]) => (
                      <div key={category}>
                        <h4 className="font-medium capitalize mb-2">{category}</h4>
                        <div className="space-y-2 pl-4">
                          {categoryPermissions.map((permission) => {
                            const hasPermission = rolePermissions.some(p => p.id === permission.id);
                            return (
                              <div key={permission.id} className="flex items-center space-x-2">
                                <Checkbox
                                  id={permission.id}
                                  checked={hasPermission}
                                  onCheckedChange={(checked) => 
                                    handleTogglePermission(permission, checked as boolean)
                                  }
                                />
                                <label
                                  htmlFor={permission.id}
                                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                                >
                                  <Badge variant="secondary" className="mr-2">
                                    {permission.code}
                                  </Badge>
                                  {permission.name}
                                </label>
                              </div>
                            );
                          })}
                        </div>
                        <Separator className="my-3" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    Selecione uma role para gerenciar suas permissões
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ShieldCheckIcon, ShieldIcon, TrashIcon, UserPlusIcon } from "@phosphor-icons/react";
import { api } from '@/lib/api';
import { AdminOnly } from '@/components/ProtectedComponent';

interface User {
  id: string;
  name: string;
  avatarUrl?: string;
  createdAt: string;
  roles: Role[];
  highestRoleLevel: number;
}

interface Role {
  id: string;
  code: string;
  name: string;
  hierarchyLevel: number;
}

interface CreateUserForm {
  email: string;
  name: string;
  password: string;
  roleId: string;
}

export default function UserManagement() {
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  
  // Create user dialog
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserForm>({
    email: '',
    name: '',
    password: '',
    roleId: ''
  });

  // Role assignment dialog
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState('');

  useEffect(() => {
    loadUsers();
    loadRoles();
  }, []);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const data = await api.listUsers();
      setUsers(data);
    } catch (err) {
      setError('Falha ao carregar usuários');
    } finally {
      setLoading(false);
    }
  };

  const loadRoles = async () => {
    try {
      const data = await api.getUserRoles();
      setRoles(data);
    } catch (err) {
      console.error('Erro ao carregar papéis:', err);
    }
  };

  const handleCreateUser = async () => {
    if (!createForm.email || !createForm.name || createForm.password.length < 8) {
      setError('Email, name, and an 8-character password are required');
      return;
    }

    setLoading(true);
    try {
      const created = await api.createUser({ email: createForm.email, name: createForm.name, password: createForm.password });
      if (createForm.roleId) {
        await api.assignUserRole(created.id, createForm.roleId);
      }
      setSuccess('User created successfully');
      setCreateDialogOpen(false);
      setCreateForm({ email: '', name: '', password: '', roleId: '' });
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setLoading(false);
    }
  };

  const handleAssignRole = async () => {
    if (!selectedUser || !selectedRoleId) return;

    setLoading(true);
    try {
      await api.assignUserRole(selectedUser.id, selectedRoleId);
      setSuccess('Papel atribuído com sucesso');
      setRoleDialogOpen(false);
      setSelectedUser(null);
      setSelectedRoleId('');
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao atribuir papel');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveRole = async (userId: string, roleId: string) => {
    if (!confirm('Tem certeza que deseja remover este papel?')) return;

    setLoading(true);
    try {
      await api.removeUserRole(userId, roleId);
      setSuccess('Papel removido com sucesso');
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao remover papel');
    } finally {
      setLoading(false);
    }
  };

  const getRoleBadgeColor = (hierarchyLevel: number) => {
    switch (hierarchyLevel) {
      case 4: return 'bg-red-500 text-white'; // System Admin
      case 3: return 'bg-orange-500 text-white'; // Tenant Admin
      case 2: return 'bg-blue-500 text-white'; // Moderator
      case 1: return 'bg-green-500 text-white'; // Developer
      case 0: return 'bg-gray-500 text-white'; // Client
      default: return 'bg-gray-300 text-black';
    }
  };

  const getRoleIcon = (hierarchyLevel: number) => {
    if (hierarchyLevel >= 3) return <ShieldCheckIcon className="w-4 h-4" />;
    if (hierarchyLevel >= 1) return <ShieldIcon className="w-4 h-4" />;
    return null;
  };

  return (
    <AdminOnly fallback={
      <div className="container mx-auto p-6">
        <Alert>
          <AlertDescription>
            Você precisa de privilégios de administrador para acessar o gerenciamento de usuários.
          </AlertDescription>
        </Alert>
      </div>
    }>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">Gerenciamento de Usuários</h1>
            <p className="text-muted-foreground">Gerencie os usuários do sistema e seus papéis</p>
          </div>
          
          <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <UserPlusIcon className="w-4 h-4 mr-2" />
                Criar Usuário
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Criar Novo Usuário</DialogTitle>
                <DialogDescription>
                  Add a teammate to this workspace with a temporary password.
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-4">
                <div>
                  <Label htmlFor="email">E-mail *</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="usuario@empresa.com"
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="password">Temporary password *</Label>
                  <Input id="password" type="password" minLength={8} value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} />
                  <p className="text-xs text-muted-foreground mt-1">Share this password through a secure channel.</p>
                </div>
                
                <div>
                  <Label htmlFor="name">Nome *</Label>
                  <Input
                    id="name"
                    placeholder="Nome completo do usuário"
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  />
                </div>
                
                <div>
                  <Label htmlFor="roleId">Papel inicial (opcional)</Label>
                  <Select value={createForm.roleId} onValueChange={(value) => setCreateForm({ ...createForm, roleId: value })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione um papel" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name} (Nível {role.hierarchyLevel})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              <DialogFooter>
                <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button onClick={handleCreateUser} disabled={loading}>
                  {loading ? 'Criando...' : 'Criar Usuário'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {error && (
          <Alert className="border-red-500">
            <AlertDescription className="text-red-700">{error}</AlertDescription>
          </Alert>
        )}

        {success && (
          <Alert className="border-green-500">
            <AlertDescription className="text-green-700">{success}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Usuários do Sistema</CardTitle>
            <CardDescription>
              Todos os usuários cadastrados e seus papéis atribuídos
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8">Carregando usuários...</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Papéis</TableHead>
                    <TableHead>Nível Máximo</TableHead>
                    <TableHead>Criado em</TableHead>
                    <TableHead>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center space-x-3">
                          {user.avatarUrl ? (
                            <img
                              src={user.avatarUrl}
                              alt={user.name}
                              className="w-8 h-8 rounded-full"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gray-300 flex items-center justify-center">
                              {user.name?.charAt(0)?.toUpperCase() || '?'}
                            </div>
                          )}
                          <span className="font-medium">{user.name || 'Unnamed User'}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {user.roles.length > 0 ? (
                            user.roles.map((role) => (
                              <div key={role.id} className="flex items-center gap-1">
                                <Badge className={getRoleBadgeColor(role.hierarchyLevel)}>
                                  {getRoleIcon(role.hierarchyLevel)}
                                  {role.name}
                                </Badge>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 w-6 p-0 text-red-500 hover:text-red-700"
                                  onClick={() => handleRemoveRole(user.id, role.id)}
                                >
                                  <TrashIcon className="w-3 h-3" />
                                </Button>
                              </div>
                            ))
                          ) : (
                            <span className="text-gray-500 text-sm">Sem papéis</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          Nível {user.highestRoleLevel >= 0 ? user.highestRoleLevel : 'Nenhum'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(user.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedUser(user);
                            setRoleDialogOpen(true);
                          }}
                        >
                          Atribuir Papel
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Atribuir Papel</DialogTitle>
              <DialogDescription>
                Atribuir um papel para {selectedUser?.name}
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4">
              <div>
                <Label htmlFor="roleSelect">Selecione o Papel</Label>
                <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha um papel para atribuir" />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((role) => (
                      <SelectItem key={role.id} value={role.id}>
                        <div className="flex items-center gap-2">
                          {getRoleIcon(role.hierarchyLevel)}
                          {role.name} (Nível {role.hierarchyLevel})
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <DialogFooter>
              <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleAssignRole} disabled={loading || !selectedRoleId}>
                {loading ? 'Atribuindo...' : 'Atribuir Papel'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminOnly>
  );
}

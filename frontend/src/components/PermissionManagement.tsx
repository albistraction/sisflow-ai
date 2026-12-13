import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CircleNotchIcon, PencilSimpleIcon, PlusIcon, TrashIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from '@/components/ui/alert';

interface Permission {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const PERMISSION_CATEGORIES = ['TICKET', 'USER', 'ROLE', 'PERMISSION', 'SYSTEM', 'REPORT', 'INTEGRATION'];

/**
 * Component for managing permissions (CRUD operations).
 */
export function PermissionManagement() {
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [filteredPermissions, setFilteredPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPermission, setEditingPermission] = useState<Permission | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    category: '',
  });

  // Fetch permissions on mount
  useEffect(() => {
    fetchPermissions();
  }, []);

  // Filter permissions by category
  useEffect(() => {
    if (selectedCategory) {
      setFilteredPermissions(permissions.filter(p => p.category === selectedCategory));
    } else {
      setFilteredPermissions(permissions);
    }
  }, [permissions, selectedCategory]);

  const fetchPermissions = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await api.get('/permissions');
      setPermissions(response.data);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch permissions';
      setError(errorMessage);
      console.error('Failed to fetch permissions:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePermission = async () => {
    try {
      const response = await api.post('/permissions', formData);
      setPermissions([...permissions, response.data]);
      setIsDialogOpen(false);
      setFormData({ code: '', name: '', description: '', category: '' });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create permission';
      setError(errorMessage);
      console.error('Failed to create permission:', err);
    }
  };

  const handleUpdatePermission = async () => {
    if (!editingPermission) return;

    try {
      const response = await api.put(`/permissions/${editingPermission.id}`, {
        name: formData.name,
        description: formData.description,
      });
      setPermissions(permissions.map(p => p.id === editingPermission.id ? response.data : p));
      setIsDialogOpen(false);
      setEditingPermission(null);
      setFormData({ code: '', name: '', description: '', category: '' });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update permission';
      setError(errorMessage);
      console.error('Failed to update permission:', err);
    }
  };

  const handleDeletePermission = async (permissionId: string) => {
    if (!confirm('Are you sure you want to delete this permission?')) return;

    try {
      await api.delete(`/permissions/${permissionId}`);
      setPermissions(permissions.filter(p => p.id !== permissionId));
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete permission';
      setError(errorMessage);
      console.error('Failed to delete permission:', err);
    }
  };

  const handleEditPermission = (permission: Permission) => {
    setEditingPermission(permission);
    setFormData({
      code: permission.code,
      name: permission.name,
      description: permission.description || '',
      category: permission.category,
    });
    setIsDialogOpen(true);
  };

  const handleOpenCreateDialog = () => {
    setEditingPermission(null);
    setFormData({ code: '', name: '', description: '', category: '' });
    setIsDialogOpen(true);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <CircleNotchIcon className="h-8 w-8 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Permission Management</CardTitle>
            <CardDescription>Manage system permissions and their categories</CardDescription>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={handleOpenCreateDialog}>
                <PlusIcon className="mr-2 h-4 w-4" />
                Create Permission
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingPermission ? 'Edit Permission' : 'Create New Permission'}</DialogTitle>
                <DialogDescription>
                  {editingPermission ? 'Update permission details' : 'Create a new permission'}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="code">Permission Code</Label>
                  <Input
                    id="code"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    disabled={!!editingPermission}
                    placeholder="e.g., ticket:create"
                  />
                </div>
                <div>
                  <Label htmlFor="name">Permission Name</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g., Create Ticket"
                  />
                </div>
                <div>
                  <Label htmlFor="category">Category</Label>
                  <Select value={formData.category} onValueChange={(value) => setFormData({ ...formData, category: value })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {PERMISSION_CATEGORIES.map(cat => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Permission description"
                  />
                </div>
                <Button onClick={editingPermission ? handleUpdatePermission : handleCreatePermission} className="w-full">
                  {editingPermission ? 'Update Permission' : 'Create Permission'}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <WarningCircleIcon className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="mb-4">
          <Label htmlFor="category-filter">Filter by Category</Label>
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger>
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All categories</SelectItem>
              {PERMISSION_CATEGORIES.map(cat => (
                <SelectItem key={cat} value={cat}>{cat}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>System</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPermissions.map((permission) => (
              <TableRow key={permission.id}>
                <TableCell>{permission.code}</TableCell>
                <TableCell>{permission.name}</TableCell>
                <TableCell>{permission.category}</TableCell>
                <TableCell>{permission.isSystem ? 'Yes' : 'No'}</TableCell>
                <TableCell>{permission.isActive ? 'Yes' : 'No'}</TableCell>
                <TableCell className="space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleEditPermission(permission)}
                    disabled={permission.isSystem}
                  >
                    <PencilSimpleIcon className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => handleDeletePermission(permission.id)}
                    disabled={permission.isSystem}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

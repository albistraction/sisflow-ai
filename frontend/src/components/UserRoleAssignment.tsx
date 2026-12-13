import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CircleNotchIcon, PlusIcon, TrashIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from '@/components/ui/alert';

interface Role {
  id: string;
  code: string;
  name: string;
  hierarchyLevel: number;
}

interface UserRole {
  id: string;
  userId: string;
  role: Role;
  isActive: boolean;
  assignedAt: string;
}

interface User {
  id: string;
  email: string;
  name: string;
}

/**
 * Component for assigning roles to users.
 */
export function UserRoleAssignment({ userId }: { userId: string }) {
  const [userRoles, setUserRoles] = useState<UserRole[]>([]);
  const [availableRoles, setAvailableRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');

  // Fetch user roles and available roles on mount
  useEffect(() => {
    fetchData();
  }, [userId]);

  const fetchData = async () => {
    setLoading(true);
    setError(null);

    try {
      const [rolesResponse, userRolesResponse] = await Promise.all([
        api.get('/roles'),
        api.get(`/users/${userId}/roles`),
      ]);

      setAvailableRoles(rolesResponse.data);
      setUserRoles(userRolesResponse.data);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch data';
      setError(errorMessage);
      console.error('Failed to fetch data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAssignRole = async () => {
    if (!selectedRoleId) return;

    try {
      await api.post(`/users/${userId}/roles/${selectedRoleId}`);
      setIsDialogOpen(false);
      setSelectedRoleId('');
      await fetchData();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to assign role';
      setError(errorMessage);
      console.error('Failed to assign role:', err);
    }
  };

  const handleRemoveRole = async (roleId: string) => {
    if (!confirm('Are you sure you want to remove this role?')) return;

    try {
      await api.delete(`/users/${userId}/roles/${roleId}`);
      await fetchData();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to remove role';
      setError(errorMessage);
      console.error('Failed to remove role:', err);
    }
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

  // Get roles that are not already assigned to the user
  const unassignedRoles = availableRoles.filter(
    role => !userRoles.some(ur => ur.role.id === role.id && ur.isActive)
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>User Role Assignment</CardTitle>
            <CardDescription>Manage roles for this user</CardDescription>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button disabled={unassignedRoles.length === 0}>
                <PlusIcon className="mr-2 h-4 w-4" />
                Assign Role
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Assign Role to User</DialogTitle>
                <DialogDescription>
                  Select a role to assign to this user
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a role" />
                  </SelectTrigger>
                  <SelectContent>
                    {unassignedRoles.map(role => (
                      <SelectItem key={role.id} value={role.id}>
                        {role.name} (Level {role.hierarchyLevel})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={handleAssignRole} className="w-full">
                  Assign Role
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Role Code</TableHead>
              <TableHead>Role Name</TableHead>
              <TableHead>Level</TableHead>
              <TableHead>Assigned At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {userRoles.filter(ur => ur.isActive).map((userRole) => (
              <TableRow key={userRole.id}>
                <TableCell>{userRole.role.code}</TableCell>
                <TableCell>{userRole.role.name}</TableCell>
                <TableCell>{userRole.role.hierarchyLevel}</TableCell>
                <TableCell>{new Date(userRole.assignedAt).toLocaleDateString()}</TableCell>
                <TableCell>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => handleRemoveRole(userRole.role.id)}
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

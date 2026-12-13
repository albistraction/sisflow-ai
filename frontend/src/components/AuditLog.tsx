import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CaretLeftIcon, CaretRightIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from '@/components/ui/alert';

interface AuditEvent {
  id: string;
  action: string;
  actor: {
    id: string;
    email: string;
    name: string;
  };
  oldValue?: string;
  newValue?: string;
  createdAt: string;
}

/**
 * Component for viewing audit logs.
 */
export function AuditLog() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(0);
  const [selectedAction, setSelectedAction] = useState<string>('');
  const [actions, setActions] = useState<string[]>([]);

  // Fetch audit events on mount and when filters change
  useEffect(() => {
    fetchAuditEvents();
  }, [page, pageSize, selectedAction]);

  const fetchAuditEvents = async () => {
    setLoading(true);
    setError(null);

    try {
      let url = `/audit/events?page=${page}&size=${pageSize}`;
      if (selectedAction) {
        url += `&action=${selectedAction}`;
      }

      const response = await api.get(url);
      setEvents(response.data.content || response.data);
      setTotalPages(response.data.totalPages || 1);

      // Extract unique actions for filter
      if (response.data.content) {
        const uniqueActions = [...new Set(response.data.content.map((e: AuditEvent) => e.action))];
        setActions(uniqueActions as string[]);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch audit events';
      setError(errorMessage);
      console.error('Failed to fetch audit events:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePreviousPage = () => {
    if (page > 0) setPage(page - 1);
  };

  const handleNextPage = () => {
    if (page < totalPages - 1) setPage(page + 1);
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
        <CardTitle>Audit Log</CardTitle>
        <CardDescription>View system audit events and changes</CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <WarningCircleIcon className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="mb-4 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="action-filter">Filter by Action</Label>
              <Select value={selectedAction} onValueChange={setSelectedAction}>
                <SelectTrigger>
                  <SelectValue placeholder="All actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All actions</SelectItem>
                  {actions.map(action => (
                    <SelectItem key={action} value={action}>{action}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="page-size">Page Size</Label>
              <Select value={pageSize.toString()} onValueChange={(value) => {
                setPageSize(parseInt(value));
                setPage(0);
              }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Old Value</TableHead>
              <TableHead>New Value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event) => (
              <TableRow key={event.id}>
                <TableCell>{new Date(event.createdAt).toLocaleString()}</TableCell>
                <TableCell>{event.action}</TableCell>
                <TableCell>{event.actor.name || event.actor.email}</TableCell>
                <TableCell className="max-w-xs truncate">{event.oldValue || '-'}</TableCell>
                <TableCell className="max-w-xs truncate">{event.newValue || '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-gray-600">
            Page {page + 1} of {totalPages}
          </div>
          <div className="space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreviousPage}
              disabled={page === 0}
            >
              <CaretLeftIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleNextPage}
              disabled={page >= totalPages - 1}
            >
              <CaretRightIcon className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

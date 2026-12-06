import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface Role {
  id: string;
  code: string;
  name: string;
  hierarchyLevel: number;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
}

/**
 * Hook to check if the current user has a specific role.
 * Uses React Query for caching and deduplication.
 */
export function useRole() {
  const {
    data: userRoles = [],
    isLoading: loading,
    error: queryError,
    refetch: refreshRoles
  } = useQuery({
    queryKey: ['user-roles'],
    queryFn: async () => {
        const response = await api.getMyRoles();
        return response;
    },
    staleTime: 0,
    retry: false // don't retry — a 401 must redirect immediately, not show unauthorized screen
  });

  const error = queryError instanceof Error ? queryError.message : null;

  const hasRole = useCallback((roleCode: string): boolean => {
    return userRoles.some(role => role.code === roleCode && role.isActive);
  }, [userRoles]);

  const hasAnyRole = useCallback((roleCodes: string[]): boolean => {
    return userRoles.some(role => 
      roleCodes.includes(role.code) && role.isActive
    );
  }, [userRoles]);

  const hasAllRoles = useCallback((roleCodes: string[]): boolean => {
    return roleCodes.every(code =>
      userRoles.some(role => role.code === code && role.isActive)
    );
  }, [userRoles]);

  const getHighestRoleLevel = useCallback((): number => {
    if (userRoles.length === 0) return -1;
    return Math.max(...userRoles.map(role => role.hierarchyLevel));
  }, [userRoles]);

  return {
    userRoles,
    hasRole,
    hasAnyRole,
    hasAllRoles,
    getHighestRoleLevel,
    refreshRoles,
    loading,
    error,
  };
}

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

/**
 * Hook to check if the current user has a specific permission.
 * Caches permission checks to avoid repeated API calls.
 */
export function usePermission() {
  const [permissionCache, setPermissionCache] = useState<Map<string, boolean>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkPermission = useCallback(async (permissionCode: string): Promise<boolean> => {
    // Check cache first
    if (permissionCache.has(permissionCode)) {
      return permissionCache.get(permissionCode) || false;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await api.post('/permissions/validate', {
        permissionCode,
      });

      const hasPermission = response.data.hasPermission;
      
      // Update cache
      setPermissionCache(prev => new Map(prev).set(permissionCode, hasPermission));
      
      return hasPermission;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to check permission';
      setError(errorMessage);
      console.error('Permission check failed:', err);
      return false;
    } finally {
      setLoading(false);
    }
  }, [permissionCache]);

  const checkAnyPermission = useCallback(async (permissionCodes: string[]): Promise<boolean> => {
    const results = await Promise.all(
      permissionCodes.map(code => checkPermission(code))
    );
    return results.some(result => result);
  }, [checkPermission]);

  const checkAllPermissions = useCallback(async (permissionCodes: string[]): Promise<boolean> => {
    const results = await Promise.all(
      permissionCodes.map(code => checkPermission(code))
    );
    return results.every(result => result);
  }, [checkPermission]);

  const clearCache = useCallback(() => {
    setPermissionCache(new Map());
  }, []);

  return {
    checkPermission,
    checkAnyPermission,
    checkAllPermissions,
    clearCache,
    loading,
    error,
  };
}

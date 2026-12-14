import type { CapabilityRole } from './types.js';

export interface RolePermissions {
  canView: boolean;
  canContribute: boolean;
  canModerate: boolean;
  canManageEvent: boolean;
  canViewArchive: boolean;
}

export function resolvePermissions(
  role: CapabilityRole | null,
  uploadsOpen: boolean
): RolePermissions {
  if (!role) {
    return {
      canView: false,
      canContribute: false,
      canModerate: false,
      canManageEvent: false,
      canViewArchive: false,
    };
  }

  switch (role) {
    case 'admin':
      return {
        canView: true,
        canContribute: true,
        canModerate: true,
        canManageEvent: true,
        canViewArchive: true,
      };
    case 'contribute':
      return {
        canView: true,
        canContribute: uploadsOpen,
        canModerate: false,
        canManageEvent: false,
        canViewArchive: false,
      };
    case 'view':
      return {
        canView: true,
        canContribute: false,
        canModerate: false,
        canManageEvent: false,
        canViewArchive: false,
      };
    case 'archive':
      return {
        canView: true,
        canContribute: false,
        canModerate: false,
        canManageEvent: false,
        canViewArchive: true,
      };
  }
}

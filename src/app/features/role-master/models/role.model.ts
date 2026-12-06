/** Who a role is for: the organization's own staff, or external (vendor-side) users. */
export type RoleType = 'INTERNAL' | 'EXTERNAL';

export const ROLE_TYPE_OPTIONS: ReadonlyArray<{ value: RoleType; label: string; hint: string }> = [
  { value: 'INTERNAL', label: 'Internal', hint: 'For the organization\'s own staff' },
  { value: 'EXTERNAL', label: 'External', hint: 'For vendor-side (external) users' },
];

export const roleTypeLabel = (t: RoleType | null | undefined): string => (t === 'EXTERNAL' ? 'External' : 'Internal');

/**
 * Role master — mirrors RoleResponseDto (pm-api/src/modules/role/dto/role-response.dto.ts).
 *
 * Every role belongs to the signed-in administrator's organization and is
 * addressed by its unique guid. Built-in roles (isSystem) are the
 * organization's copies of the roles the application's permissions are written
 * against: their description and remarks can change, not their name, type or
 * status, and they cannot be deleted.
 */
export interface Role {
  id: number;
  /** Unique identifier — every API call addresses the role by it. */
  guid: string;
  organizationId: string | null;
  /** Server-generated per-organization sequence (e.g. "0001"). */
  code: string | null;
  name: string;
  roleType: RoleType;
  description?: string | null;
  remarks?: string | null;
  isActive: boolean;
  isSystem: boolean;
  /** Users of the organization who have this role. */
  userCount: number;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** A role offered in the user screens (GET /roles/options). */
export interface RoleOption {
  id: number;
  guid: string;
  code?: string | null;
  name: string;
  roleType: RoleType;
  isSystem: boolean;
}

/** Only these are accepted by the backend's RoleQueryDto.sortBy (ROLE_SORT_FIELDS). */
export type RoleSortField = 'code' | 'name' | 'roleType' | 'createdAt';
export type SortDirection = 'asc' | 'desc';

export interface RoleFilter {
  search: string;
  status: 'all' | 'active' | 'inactive';
  roleType: 'all' | RoleType;
}

export const DEFAULT_ROLE_FILTER: RoleFilter = {
  search: '',
  status: 'all',
  roleType: 'all',
};

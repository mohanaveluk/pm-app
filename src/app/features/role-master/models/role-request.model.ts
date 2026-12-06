import { RoleSortField, RoleType } from './role.model';

/**
 * Mirrors CreateRoleDto. `code` is deliberately absent — it is server-generated
 * as a per-organization sequence starting at 0001; the organization comes from the token.
 */
export interface CreateRoleRequest {
  name: string;
  roleType: RoleType;
  description?: string | null;
  isActive?: boolean;
  remarks?: string | null;
}

/** Mirrors UpdateRoleDto = PartialType(CreateRoleDto). Code stays immutable. */
export type UpdateRoleRequest = Partial<CreateRoleRequest>;

/** Mirrors RoleQueryDto — `limit`/`sortOrder`. */
export interface RoleQueryParams {
  page: number;
  limit: number;
  sortBy: RoleSortField;
  sortOrder: 'ASC' | 'DESC';
  search?: string;
  isActive?: boolean;
  roleType?: RoleType;
}

import { Role, RoleOption } from './role.model';

/**
 * Every pm-api endpoint wraps its payload in ResponseDto
 * (pm-api/src/common/dto/response.dto.ts).
 */
export interface ApiEnvelope<T> {
  status: boolean;
  message: string;
  data: T;
  timestamp: string;
}

/** Mirrors RoleListResponseDto. */
export interface PagedRoles {
  items: Role[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type RoleResponse = ApiEnvelope<Role>;
export type PagedRoleResponse = ApiEnvelope<PagedRoles>;
export type RoleOptionsResponse = ApiEnvelope<RoleOption[]>;
export type RoleDeleteResponse = ApiEnvelope<null>;

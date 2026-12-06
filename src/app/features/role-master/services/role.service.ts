import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { RoleType } from '../models/role.model';
import { CreateRoleRequest, RoleQueryParams, UpdateRoleRequest } from '../models/role-request.model';
import { PagedRoleResponse, RoleDeleteResponse, RoleOptionsResponse, RoleResponse } from '../models/role-response.model';

/**
 * Thin HTTP layer over RoleController (pm-api /roles). Auth headers and error
 * normalization are handled by the app's HTTP interceptor.
 */
@Injectable({ providedIn: 'root' })
export class RoleService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/roles`;

  /** GET /roles — the organization's roles (built-in and its own), paged, searchable, filterable. */
  getRoles(params: RoleQueryParams): Observable<PagedRoleResponse> {
    let httpParams = new HttpParams()
      .set('page', params.page)
      .set('limit', params.limit)
      .set('sortBy', params.sortBy)
      .set('sortOrder', params.sortOrder);
    if (params.search) httpParams = httpParams.set('search', params.search);
    if (params.isActive !== undefined) httpParams = httpParams.set('isActive', params.isActive);
    if (params.roleType) httpParams = httpParams.set('roleType', params.roleType);
    return this.http.get<PagedRoleResponse>(this.baseUrl, { params: httpParams });
  }

  /** GET /roles/options — active roles for the user screens, optionally of one type. */
  getRoleOptions(roleType?: RoleType | null): Observable<RoleOptionsResponse> {
    const params = roleType ? new HttpParams().set('roleType', roleType) : undefined;
    return this.http.get<RoleOptionsResponse>(`${this.baseUrl}/options`, { params });
  }

  /** GET /roles/:guid */
  getRoleByGuid(guid: string): Observable<RoleResponse> {
    return this.http.get<RoleResponse>(`${this.baseUrl}/${guid}`);
  }

  /** POST /roles — code is server-generated; organization resolved from the token. */
  createRole(request: CreateRoleRequest): Observable<RoleResponse> {
    return this.http.post<RoleResponse>(this.baseUrl, request);
  }

  /** PUT /roles/:guid — built-in roles: description and remarks only. */
  updateRole(guid: string, request: UpdateRoleRequest): Observable<RoleResponse> {
    return this.http.put<RoleResponse>(`${this.baseUrl}/${guid}`, request);
  }

  /** DELETE /roles/:guid — soft delete; refused for built-in roles and (409) while users have the role. */
  deleteRole(guid: string): Observable<RoleDeleteResponse> {
    return this.http.delete<RoleDeleteResponse>(`${this.baseUrl}/${guid}`);
  }
}

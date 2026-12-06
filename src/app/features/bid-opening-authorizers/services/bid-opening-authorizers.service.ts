import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  ApiEnvelope, AuthorizationProjectOption, AuthorizationRequest, AuthorizationSortField, AuthorizationStatus, AuthorizedUserType,
  BidOpeningAuthorization, EligibleUsers, PagedAuthorizations,
} from '../models/bid-opening.model';

export interface AuthorizationQuery {
  page: number;
  limit: number;
  sortBy: AuthorizationSortField;
  sortOrder: 'ASC' | 'DESC';
  search?: string;
  client?: string;
  userType?: AuthorizedUserType;
  status?: AuthorizationStatus;
}

/** Thin HTTP layer over pm-api /bid-opening-authorizers. */
@Injectable({ providedIn: 'root' })
export class BidOpeningAuthorizersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/bid-opening-authorizers`;

  list(q: AuthorizationQuery): Observable<ApiEnvelope<PagedAuthorizations>> {
    let p = new HttpParams().set('page', q.page).set('limit', q.limit).set('sortBy', q.sortBy).set('sortOrder', q.sortOrder);
    if (q.search) p = p.set('search', q.search);
    if (q.client) p = p.set('client', q.client);
    if (q.userType) p = p.set('userType', q.userType);
    if (q.status) p = p.set('status', q.status);
    return this.http.get<ApiEnvelope<PagedAuthorizations>>(this.baseUrl, { params: p });
  }

  get(id: string): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.get<ApiEnvelope<BidOpeningAuthorization>>(`${this.baseUrl}/${id}`);
  }

  projectOptions(): Observable<ApiEnvelope<AuthorizationProjectOption[]>> {
    return this.http.get<ApiEnvelope<AuthorizationProjectOption[]>>(`${this.baseUrl}/project-options`);
  }

  eligibleUsers(projectId: string | null): Observable<ApiEnvelope<EligibleUsers>> {
    return this.http.get<ApiEnvelope<EligibleUsers>>(projectId ? `${this.baseUrl}/project/${projectId}/eligible-users` : `${this.baseUrl}/eligible-users`);
  }

  create(body: AuthorizationRequest): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.post<ApiEnvelope<BidOpeningAuthorization>>(this.baseUrl, body);
  }

  update(id: string, body: AuthorizationRequest): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.put<ApiEnvelope<BidOpeningAuthorization>>(`${this.baseUrl}/${id}`, body);
  }

  setStatus(id: string, status: AuthorizationStatus): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.patch<ApiEnvelope<BidOpeningAuthorization>>(`${this.baseUrl}/${id}/status`, { status });
  }

  revokeUser(id: string, assignmentId: string): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.delete<ApiEnvelope<BidOpeningAuthorization>>(`${this.baseUrl}/${id}/users/${assignmentId}`);
  }

  resendInvitation(id: string, assignmentId: string): Observable<ApiEnvelope<BidOpeningAuthorization>> {
    return this.http.post<ApiEnvelope<BidOpeningAuthorization>>(`${this.baseUrl}/${id}/users/${assignmentId}/resend-invitation`, {});
  }

  remove(id: string): Observable<ApiEnvelope<null>> {
    return this.http.delete<ApiEnvelope<null>>(`${this.baseUrl}/${id}`);
  }
}

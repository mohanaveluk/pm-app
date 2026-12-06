import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiEnvelope, BidOpeningDetail, BidOpeningItem, BidOpeningQuery, BidPasswordStatus, Paged } from '../models/bid-opening.model';

/** Thin HTTP layer over pm-api /bid-opening. Secrets only travel in request bodies. */
@Injectable({ providedIn: 'root' })
export class BidOpeningService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/bid-opening`;

  list(q: BidOpeningQuery): Observable<ApiEnvelope<Paged<BidOpeningItem>>> {
    let p = new HttpParams().set('page', q.page).set('limit', q.limit).set('sortBy', q.sortBy).set('sortOrder', q.sortOrder);
    if (q.search) p = p.set('search', q.search);
    if (q.stage && q.stage !== 'ALL') p = p.set('stage', q.stage);
    if (q.closingFrom) p = p.set('closingFrom', q.closingFrom);
    if (q.closingTo) p = p.set('closingTo', q.closingTo);
    return this.http.get<ApiEnvelope<Paged<BidOpeningItem>>>(this.baseUrl, { params: p });
  }

  get(rfqId: string): Observable<ApiEnvelope<BidOpeningDetail>> {
    return this.http.get<ApiEnvelope<BidOpeningDetail>>(`${this.baseUrl}/${rfqId}`);
  }

  authorize(rfqId: string, password: string): Observable<ApiEnvelope<BidOpeningDetail>> {
    return this.http.post<ApiEnvelope<BidOpeningDetail>>(`${this.baseUrl}/${rfqId}/authorize`, { password });
  }

  passwordStatus(): Observable<ApiEnvelope<BidPasswordStatus>> {
    return this.http.get<ApiEnvelope<BidPasswordStatus>>(`${this.baseUrl}/password`);
  }

  requestOtp(): Observable<ApiEnvelope<{ maskedEmail: string; expiresInSeconds: number; resendAfterSeconds: number }>> {
    return this.http.post<ApiEnvelope<{ maskedEmail: string; expiresInSeconds: number; resendAfterSeconds: number }>>(`${this.baseUrl}/password/request-otp`, {});
  }

  verifyOtp(code: string): Observable<ApiEnvelope<{ resetTicket: string; expiresInSeconds: number }>> {
    return this.http.post<ApiEnvelope<{ resetTicket: string; expiresInSeconds: number }>>(`${this.baseUrl}/password/verify-otp`, { code });
  }

  setPassword(resetTicket: string, newPassword: string): Observable<ApiEnvelope<BidPasswordStatus>> {
    return this.http.post<ApiEnvelope<BidPasswordStatus>>(`${this.baseUrl}/password`, { resetTicket, newPassword });
  }
}

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, lastValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { safeName, saveBlob } from '../../request-for-quotation/services/rfq.service';
import { ApiEnvelope, BidListPage, BidListQuery, BidRecord, BidRfqDetail } from '../models/bid.model';

/** Thin HTTP layer over pm-api /bids. Every rule (who sees what, sealed prices) is enforced by the API. */
@Injectable({ providedIn: 'root' })
export class BidService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/bids`;

  list(q: BidListQuery): Observable<ApiEnvelope<BidListPage>> {
    let p = new HttpParams().set('page', q.page).set('limit', q.limit);
    if (q.search) p = p.set('search', q.search);
    if (q.bidType) p = p.set('bidType', q.bidType);
    return this.http.get<ApiEnvelope<BidListPage>>(this.baseUrl, { params: p });
  }

  /** One RFQ's revisions (newest first), each with its own bid records. */
  detail(rfqId: string): Observable<ApiEnvelope<BidRfqDetail>> {
    return this.http.get<ApiEnvelope<BidRfqDetail>>(`${this.baseUrl}/rfq/${rfqId}`);
  }

  sendForEvaluation(bidId: string): Observable<ApiEnvelope<BidRfqDetail>> {
    return this.http.post<ApiEnvelope<BidRfqDetail>>(`${this.baseUrl}/${bidId}/send-for-evaluation`, {});
  }

  /** GET /bids/:id/pdf → "RFQ02-0000001-Rev1-Technical-Bid-Gulf-Steel.pdf". */
  async downloadPdf(bid: BidRecord, rfq: { rfqNumber: string; revisionNo: number }): Promise<void> {
    const blob = await lastValueFrom(this.http.get(`${this.baseUrl}/${bid.id}/pdf`, { responseType: 'blob' }));
    const kind = bid.bidType === 'TECHNICAL' ? 'Technical-Bid' : bid.bidType === 'BUDGETARY' ? 'Budgetary-Bid' : 'Commercial-Bid';
    saveBlob(blob, `${safeName(rfq.rfqNumber)}-Rev${rfq.revisionNo}-${kind}-${safeName(bid.vendorName).slice(0, 60)}.pdf`);
  }
}

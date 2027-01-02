import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, lastValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  ApiEnvelope, Rfq, RfqAcknowledgementForm, RfqAcknowledgementRequest, RfqDefaults, RfqListPage, RfqMaterialListResult, RfqQueryParams,
  RfqMaterialOptionPage, RfqRequisitionContent, RfqRequisitionOption, RfqRevisionHistory, RfqSaveRequest, RfqShareRecipient, RfqShareRequest,
  RfqShareResult, RfqStatus, RfqVendorDocument, RfqVendorEntry, RfqVendorOption, RfqVendorResponseRequest,
} from '../models/rfq.model';

/** What a downloaded RFQ PDF holds: the whole RFQ with the quotation(s), or the vendor quotation only. */
export type RfqPdfContent = 'full' | 'quotation';

/** Thin HTTP layer over RfqController (pm-api /rfqs). */
@Injectable({ providedIn: 'root' })
export class RfqService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/rfqs`;

  getRfqs(params: RfqQueryParams): Observable<ApiEnvelope<RfqListPage>> {
    let p = new HttpParams()
      .set('page', params.page).set('limit', params.limit)
      .set('sortBy', params.sortBy).set('sortOrder', params.sortOrder);
    if (params.search) p = p.set('search', params.search);
    if (params.status) p = p.set('status', params.status);
    if (params.projectId) p = p.set('projectId', params.projectId);
    if (params.groupBy) p = p.set('groupBy', params.groupBy);
    if (params.vendorStatus?.length) p = p.set('vendorStatus', params.vendorStatus.join(','));
    if (params.forQuotation) p = p.set('forQuotation', 'true');
    if (params.includeSuperseded) p = p.set('includeSuperseded', 'true');
    return this.http.get<ApiEnvelope<RfqListPage>>(this.baseUrl, { params: p });
  }

  getRfq(id: string): Observable<ApiEnvelope<Rfq>> {
    return this.http.get<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}`);
  }

  getDefaults(): Observable<ApiEnvelope<RfqDefaults>> {
    return this.http.get<ApiEnvelope<RfqDefaults>>(`${this.baseUrl}/defaults`);
  }

  /** Approved requisitions (optionally of one project). */
  getRequisitionOptions(projectId?: string | null, search?: string, excludeRfqId?: string | null): Observable<ApiEnvelope<RfqRequisitionOption[]>> {
    let p = new HttpParams();
    if (projectId) p = p.set('projectId', projectId);
    if (search) p = p.set('search', search);
    if (excludeRfqId) p = p.set('excludeRfqId', excludeRfqId);
    return this.http.get<ApiEnvelope<RfqRequisitionOption[]>>(`${this.baseUrl}/requisition-options`, { params: p });
  }

  /** Lines (with open quantity), compliance items, deviations and documents of the requisitions. */
  getRequisitionContent(ids: string[], excludeRfqId?: string | null): Observable<ApiEnvelope<RfqRequisitionContent>> {
    let p = new HttpParams().set('ids', ids.join(','));
    if (excludeRfqId) p = p.set('excludeRfqId', excludeRfqId);
    return this.http.get<ApiEnvelope<RfqRequisitionContent>>(`${this.baseUrl}/requisition-content`, { params: p });
  }

  /** Material Master rows for the price schedule (code, description, group, commodity, manufacturer), paged. */
  getMaterialOptions(search: string, page = 1, limit = 10): Observable<ApiEnvelope<RfqMaterialOptionPage>> {
    let p = new HttpParams().set('page', page).set('limit', limit);
    if (search.trim()) p = p.set('search', search.trim());
    return this.http.get<ApiEnvelope<RfqMaterialOptionPage>>(`${this.baseUrl}/material-options`, { params: p });
  }

  getVendorOptions(search?: string): Observable<ApiEnvelope<RfqVendorOption[]>> {
    let p = new HttpParams();
    if (search) p = p.set('search', search);
    return this.http.get<ApiEnvelope<RfqVendorOption[]>>(`${this.baseUrl}/vendor-options`, { params: p });
  }

  /** Vendor: my Vendor Master documents (always included in my response). */
  getVendorDocuments(id: string): Observable<ApiEnvelope<RfqVendorDocument[]>> {
    return this.http.get<ApiEnvelope<RfqVendorDocument[]>>(`${this.baseUrl}/${id}/vendor-documents`);
  }

  // ── Revisions ────────────────────────────────────────────────────

  /** Revision History: every revision of the RFQ that `id` belongs to, newest first. */
  getRevisionHistory(id: string): Observable<ApiEnvelope<RfqRevisionHistory>> {
    return this.http.get<ApiEnvelope<RfqRevisionHistory>>(`${this.baseUrl}/${id}/revisions`);
  }

  /** New Version: the next revision (draft) from the latest issued one. */
  createRevision(id: string): Observable<ApiEnvelope<Rfq>> {
    return this.http.post<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}/revisions`, {});
  }

  // ── Vendors & sharing ────────────────────────────────────────────

  /** Sends the RFQ email to one vendor again. */
  resendVendorEmail(id: string, rfqVendorId: string): Observable<ApiEnvelope<RfqVendorEntry>> {
    return this.http.post<ApiEnvelope<RfqVendorEntry>>(`${this.baseUrl}/${id}/vendors/${rfqVendorId}/resend`, {});
  }

  /** Material requisition users a vendor response can be shared with. */
  getShareRecipients(id: string): Observable<ApiEnvelope<RfqShareRecipient[]>> {
    return this.http.get<ApiEnvelope<RfqShareRecipient[]>>(`${this.baseUrl}/${id}/share-recipients`);
  }

  /** Shares one vendor's response (prices only when includePrices — enforced by the API). */
  shareResponse(id: string, rfqVendorId: string, request: RfqShareRequest): Observable<ApiEnvelope<RfqShareResult>> {
    return this.http.post<ApiEnvelope<RfqShareResult>>(`${this.baseUrl}/${id}/vendors/${rfqVendorId}/share`, request);
  }

  /** Reads an Excel / CSV material list into price-schedule lines (nothing is saved). */
  parseMaterialList(file: File): Observable<ApiEnvelope<RfqMaterialListResult>> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<ApiEnvelope<RfqMaterialListResult>>(`${this.baseUrl}/material-list/parse`, form);
  }

  uploadDocument(file: File): Observable<{ message: string; url: string }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<{ message: string; url: string }>(`${this.baseUrl}/documents/upload`, form);
  }

  create(request: RfqSaveRequest): Observable<ApiEnvelope<Rfq>> {
    return this.http.post<ApiEnvelope<Rfq>>(this.baseUrl, request);
  }

  update(id: string, request: RfqSaveRequest): Observable<ApiEnvelope<Rfq>> {
    return this.http.put<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}`, request);
  }

  /** Extend the bid closing date of an issued revision (BID-001); every vendor is emailed. */
  extendBidClosing(id: string, request: { bidClosingDate: string; reason: string }): Observable<ApiEnvelope<Rfq>> {
    return this.http.post<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}/bid-closing-date`, request);
  }

  issue(id: string): Observable<ApiEnvelope<Rfq>> {
    return this.http.post<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}/issue`, {});
  }

  saveVendorResponse(id: string, request: RfqVendorResponseRequest): Observable<ApiEnvelope<Rfq>> {
    return this.http.put<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}/vendor-response`, request);
  }

  changeStatus(id: string, status: RfqStatus): Observable<ApiEnvelope<Rfq>> {
    return this.http.patch<ApiEnvelope<Rfq>>(`${this.baseUrl}/${id}/status`, { status });
  }

  /** The RFQ Acknowledgement Form (vendor). */
  getAcknowledgementForm(id: string): Observable<ApiEnvelope<RfqAcknowledgementForm>> {
    return this.http.get<ApiEnvelope<RfqAcknowledgementForm>>(`${this.baseUrl}/${id}/acknowledgement`);
  }

  acknowledge(id: string, request: RfqAcknowledgementRequest): Observable<ApiEnvelope<RfqAcknowledgementForm>> {
    return this.http.post<ApiEnvelope<RfqAcknowledgementForm>>(`${this.baseUrl}/${id}/acknowledge`, request);
  }

  /**
   * Downloads the RFQ as a PDF (issued RFQs and later — a draft is refused).
   * GET /rfqs/:id/pdf → "RFQ-<number>-Rev<n>.pdf". With a vendor (company
   * users): that vendor's copy, with its response or the RFQ alone
   * (?vendor=<rfqVendorId>&withResponse=false) → "RFQ-<number>-Rev<n>-<vendor>.pdf".
   */
  async downloadPdf(
    rfq: { id: string; rfqNumber: string; revisionNo: number },
    vendor: { rfqVendorId: string; withResponse: boolean; vendorName: string } | null = null,
    content: RfqPdfContent = 'full',
    /** Two-part RFQs: only the Technical or the Commercial Bid. */
    part: 'TECHNICAL' | 'COMMERCIAL' | null = null,
  ): Promise<void> {
    const params: Record<string, string> = vendor ? { vendor: vendor.rfqVendorId, withResponse: String(vendor.withResponse) } : {};
    if (content === 'quotation') params['content'] = 'quotation';
    if (part) params['part'] = part.toLowerCase();
    const blob = await lastValueFrom(this.http.get(`${this.baseUrl}/${rfq.id}/pdf`, { params, responseType: 'blob' }));
    const suffix = vendor ? `-${safeName(vendor.vendorName).slice(0, 60)}` : '';
    const kind = content === 'quotation' ? 'Vendor-Quotation' : 'Full-RFQ';
    const bid = part === 'TECHNICAL' ? '-Technical-Bid' : part === 'COMMERCIAL' ? '-Commercial-Bid' : '';
    saveBlob(blob, `${safeName(rfq.rfqNumber)}-Rev${rfq.revisionNo}-${kind}${bid}${suffix}.pdf`);
  }

  /** The material list template (.xlsx): Sr# | Material Name | Unit | RFQ Quantity. */
  async downloadMaterialListTemplate(): Promise<void> {
    const blob = await lastValueFrom(this.http.get(`${this.baseUrl}/material-list/template`, { responseType: 'blob' }));
    saveBlob(blob, 'RFQ-Material-List-Template.xlsx');
  }

  delete(id: string): Observable<ApiEnvelope<null>> {
    return this.http.delete<ApiEnvelope<null>>(`${this.baseUrl}/${id}`);
  }
}

/** A file-name-safe version of a text. */
export function safeName(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Saves a downloaded file under the given name. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

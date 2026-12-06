import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { environment } from '../../../../../environments/environment';

export interface RfqAccessHistoryDialogData {
  rfqId: string;
  rfqNumber: string;
  sealedBid: boolean;
}

/** Mirrors pm-api RfqAccessHistoryRow. */
export interface RfqAccessHistoryRow {
  id: string;
  accessedAt: string;
  eventType: string;
  revisionNo: number | null;
  userEmail: string | null;
  userType: string | null;
  resourceType: string | null;
  sealedBid: boolean | null;
  bidOpeningStatus: string | null;
  pricesVisible: boolean | null;
  accessGranted: boolean;
  denialReason: string | null;
  ipAddress: string | null;
}

export interface RfqAccessHistorySummary {
  views: number; viewers: number; sealedViews: number; priceViews: number; refused: number; downloads: number;
}

interface HistoryPage { items: RfqAccessHistoryRow[]; total: number; page: number; limit: number; summary: RfqAccessHistorySummary }

/** How each audit event reads in the history. */
export const RFQ_ACCESS_EVENT_LABELS: Record<string, string> = {
  RFQ_OPENED: 'Viewed the RFQ',
  RFQ_PDF_DOWNLOADED: 'Downloaded the PDF',
  PRICES_VIEWED: 'Viewed — prices visible',
  PRICES_RESTRICTED: 'Viewed — prices restricted',
  BID_OPENING_VIEWED: 'Opened Bid Opening',
  AUTHORIZATION_SUCCEEDED: 'Authorized the bid opening',
  AUTHORIZATION_FAILED: 'Bid opening authorization failed',
  PRICES_RELEASED: 'Prices released',
  BID_OPENING_CANCELLED: 'Bid opening cancelled',
  OTP_REQUESTED: 'Requested a verification code',
  OTP_VERIFIED: 'Verified a code',
  OTP_FAILED: 'Code verification failed',
  BID_PASSWORD_SET: 'Set the bid opening password',
  UNAUTHORIZED_ACCESS: 'Refused — not authorized',
};

const USER_TYPE_LABELS: Record<string, string> = { INTERNAL: 'Company', EXTERNAL: 'External', VENDOR: 'Vendor' };

type Filter = 'all' | 'sealed' | 'unsealed' | 'refused';

/**
 * Who viewed an RFQ (every revision), and whether it was a sealed bid and the
 * prices were visible at the time — read from the append-only RFQ access
 * audit. Administrators only (the API enforces it).
 */
@Component({
  selector: 'app-rfq-access-history-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatPaginatorModule,
    MatProgressSpinnerModule, MatTooltipModule,
  ],
  templateUrl: './rfq-access-history-dialog.component.html',
  styleUrl: './rfq-access-history-dialog.component.scss',
})
export class RfqAccessHistoryDialogComponent {
  private readonly http = inject(HttpClient);
  protected readonly data = inject<RfqAccessHistoryDialogData>(MAT_DIALOG_DATA);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly rows = signal<RfqAccessHistoryRow[]>([]);
  protected readonly total = signal(0);
  protected readonly summary = signal<RfqAccessHistorySummary | null>(null);
  protected readonly page = signal(0);
  protected readonly pageSize = signal(50);
  /** Filters the loaded page (the summary covers the whole history). */
  protected readonly filter = signal<Filter>('all');

  protected readonly visibleRows = computed(() => {
    const f = this.filter();
    return this.rows().filter((r) => f === 'all'
      || (f === 'sealed' && r.sealedBid === true)
      || (f === 'unsealed' && r.sealedBid !== true)
      || (f === 'refused' && !r.accessGranted));
  });

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const params = new HttpParams().set('page', this.page() + 1).set('limit', this.pageSize());
      const res = await lastValueFrom(this.http.get<{ data: HistoryPage }>(
        `${environment.apiUrl}/v1/rfq-access-audit/rfq/${this.data.rfqId}/history`, { params }));
      this.rows.set(res.data.items ?? []);
      this.total.set(res.data.total ?? 0);
      this.summary.set(res.data.summary ?? null);
    } catch (err) {
      const status = (err as HttpErrorResponse)?.status;
      this.error.set(status === 403 ? 'Only administrators can see the access history.' : 'Unable to load the access history.');
    } finally {
      this.loading.set(false);
    }
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
    void this.load();
  }

  protected eventLabel(e: string): string { return RFQ_ACCESS_EVENT_LABELS[e] ?? e; }
  protected userTypeLabel(t: string | null): string { return t ? (USER_TYPE_LABELS[t] ?? t) : '—'; }
}

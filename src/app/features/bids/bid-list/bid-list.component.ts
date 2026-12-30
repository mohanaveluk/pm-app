import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RFQ_NDA_LABELS, RfqNdaScope, RfqStatus, rfqStatusLabel } from '../../request-for-quotation/models/rfq.model';
import { BID_TYPE_LABELS, BidListItem, BidType } from '../models/bid.model';
import { BidService } from '../services/bid.service';
import { ColumnDef, ColumnSettings } from '../../../shared/components/column-settings/column-settings';
import { ColumnSettingsComponent } from '../../../shared/components/column-settings/column-settings.component';

/** Columns of the list; Column Settings shows or hides the optional ones (remembered in this browser). */
const COLUMN_DEFS: ColumnDef[] = [
  { key: 'rfq', label: 'RFQ', alwaysVisible: true },
  { key: 'project', label: 'Project' },
  { key: 'revision', label: 'Latest Revision' },
  { key: 'type', label: 'RFQ Type' },
  { key: 'vendors', label: 'Vendors' },
  { key: 'bids', label: 'Bid Submissions' },
  { key: 'bidClosingDate', label: 'Bid Closing' },
  { key: 'lastSubmittedAt', label: 'Latest Submission' },
  { key: 'status', label: 'Status', alwaysVisible: true },
  { key: 'actions', label: 'Actions', alwaysVisible: true },
];
const DEFAULT_HIDDEN = ['project', 'bidClosingDate'];

/**
 * Bids: one row per RFQ that has bids, shown by its latest revision — the
 * number of bid records (a Technical and Commercial RFQ gives two per vendor),
 * the latest submission. A row opens the RFQ's revisions and their bids.
 */
@Component({
  selector: 'app-bid-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ColumnSettingsComponent, DatePipe, MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule, MatSelectModule,
    MatTableModule, MatTooltipModule,
  ],
  templateUrl: './bid-list.component.html',
  styleUrls: [
    '../../material-requisition/material-requisition-list/material-requisition-list.component.scss',
    '../../request-for-quotation/rfq-list/rfq-list.component.scss',
    './bid-list.component.scss',
  ],
})
export class BidListComponent {
  private readonly service = inject(BidService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = new ColumnSettings(COLUMN_DEFS, 'pm_bid_list_columns', DEFAULT_HIDDEN);
  protected readonly skeletonRows = Array.from({ length: 6 });
  protected readonly bidTypes = Object.entries(BID_TYPE_LABELS) as Array<[BidType, string]>;

  protected readonly rows = signal<BidListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly search = signal('');
  protected readonly bidType = signal<BidType | null>(null);
  protected readonly hasFilters = computed(() => !!(this.search() || this.bidType()));

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  constructor() {
    this.reload$.pipe(
      switchMap(() => {
        this.loading.set(true);
        this.error.set(null);
        return this.service.list({
          page: this.page() + 1, limit: this.pageSize(), search: this.search() || undefined, bidType: this.bidType() ?? undefined,
        }).pipe(
          tap((res) => {
            this.rows.set(res.data?.items ?? []);
            this.total.set(res.data?.total ?? 0);
            this.loading.set(false);
          }),
          catchError((err: HttpErrorResponse) => {
            this.error.set(err?.status === 403 ? 'You do not have permission to view bids.' : 'Unable to load bids. Please try again.');
            this.rows.set([]);
            this.total.set(0);
            this.loading.set(false);
            return of(null);
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    this.search$.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((term) => {
      this.search.set(term);
      this.page.set(0);
      this.reload$.next();
    });
    this.reload$.next();
  }

  protected refresh(): void { this.reload$.next(); }
  protected onSearch(event: Event): void { this.search$.next((event.target as HTMLInputElement).value.trim()); }
  protected clearSearch(input: HTMLInputElement): void {
    input.value = '';
    this.search$.next('');
  }
  protected setBidType(type: BidType | null): void {
    this.bidType.set(type);
    this.page.set(0);
    this.reload$.next();
  }
  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.reload$.next();
  }

  protected open(row: BidListItem): void { void this.router.navigate(['/bids', row.rfqId]); }

  protected typeLabel(v: RfqNdaScope | null): string { return v ? RFQ_NDA_LABELS[v] : 'Commercial'; }
  protected statusText(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }
  protected vendorSummary(r: BidListItem): string {
    const names = r.vendorNames ?? [];
    if (!names.length) return `${r.vendorCount} vendor${r.vendorCount === 1 ? '' : 's'}`;
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
  }
  protected trackRow = (_: number, r: BidListItem) => r.masterId;
}

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqPdfDialogComponent } from '../../components/rfq-pdf-dialog/rfq-pdf-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { RfqService } from '../../services/rfq.service';
import {
  RFQ_BID_PART_LABELS, RfqBidPart,
  RFQ_STATUS_HINTS, RFQ_VENDOR_STATUS_LABELS, RfqListItem, RfqStatus, RfqVendorStatus, rfqStatusLabel,
} from '../../models/rfq.model';
import { canDownloadRfqPdf, pdfErrorMessage } from '../../models/rfq-pdf';
import { MatSnackBar } from '@angular/material/snack-bar';
import { VendorRfqAccessService } from '../../../../core/rbac/vendor-rfq-access.service';
import { ColumnDef, ColumnSettings } from '../../../../shared/components/column-settings/column-settings';
import { ColumnSettingsComponent } from '../../../../shared/components/column-settings/column-settings.component';

/** A list row: one RFQ, or one bid (Technical / Commercial) of a two-part RFQ. */
type VendorRfqRow = RfqListItem & { part: RfqBidPart | null };

/** Filter by my own status on each RFQ. */
type Stage = 'all' | RfqVendorStatus;

/** The two ways to list: one row per bid (Technical / Commercial), or RFQs with their bids underneath. */
export type VendorListView = 'bids' | 'grouped';

/** Columns of both views; Column Settings shows or hides the optional ones (remembered per menu in this browser). */
export const VENDOR_RFQ_COLUMNS: ColumnDef[] = [
  { key: 'rfqNumber', label: 'RFQ No.', alwaysVisible: true },
  { key: 'part', label: 'Bid Type' },
  { key: 'subject', label: 'Subject' },
  { key: 'customer', label: 'Project / Client' },
  { key: 'issueDate', label: 'Issue Date' },
  { key: 'bidClosingDate', label: 'Bid Closing' },
  { key: 'items', label: 'Items' },
  { key: 'status', label: 'Status' },
  { key: 'action', label: 'Action', alwaysVisible: true },
];
const DEFAULT_HIDDEN = ['issueDate'];
/** Columns of the individual (one row per bid) view only. */
const BIDS_VIEW_ONLY = new Set(['part']);

/** The button of one bid, by where the quotation stands. */
export interface BidAction { label: string; icon: string; primary: boolean; hint: string; edit: boolean }

/** Same day boundary as the API: the bid closing date has passed everywhere (earliest time zone). */
export function closingPassed(bidClosingDate: string | null | undefined, now = new Date()): boolean {
  return !!bidClosingDate && bidClosingDate.slice(0, 10) < new Date(now.getTime() - 12 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * What the bid's button says (the API stays the judge of what may be saved):
 * - not submitted, RFQ open → Submit Quotation;
 * - submitted, before the bid closing date → Update Quotation (it can still be changed);
 * - submitted, closing passed or RFQ no longer open → View Quotation (read only);
 * - declined, or the RFQ closed before a quotation was sent → View RFQ.
 */
export function bidActionOf(r: Pick<RfqListItem, 'status' | 'myStatus' | 'bidClosingDate'>, now = new Date()): BidAction {
  const open = r.status === 'ISSUED';
  if (r.myStatus === 'RESPONDED') {
    return open && !closingPassed(r.bidClosingDate, now)
      ? { label: 'Update Quotation', icon: 'edit', primary: false, edit: true, hint: 'Your quotation is submitted — you can still change it until the bid closing date' }
      : { label: 'View Quotation', icon: 'visibility', primary: false, edit: false, hint: 'Your submitted quotation (read only — the bid closing date has passed or the RFQ is closed)' };
  }
  if (open && (r.myStatus === 'ISSUED' || r.myStatus === 'ACKNOWLEDGED')) {
    return { label: 'Submit Quotation', icon: 'edit_note', primary: true, edit: true, hint: 'Fill in and submit your quotation' };
  }
  return { label: 'View RFQ', icon: 'visibility', primary: false, edit: false, hint: r.myStatus === 'DECLINED' ? 'You declined this RFQ (read only)' : 'This RFQ is no longer open for quotations (read only)' };
}

/** One bid of an RFQ, as a child row of the grouped view. */
export interface VendorBidRow { rfq: RfqListItem; part: RfqBidPart | null }

/** The bids of an RFQ: Technical and Commercial for a two-part RFQ, otherwise its one quotation (named by no type). */
export function bidRowsOf(r: RfqListItem): VendorBidRow[] {
  const parts = r.bidParts ?? [];
  return parts.includes('TECHNICAL') && parts.includes('COMMERCIAL')
    ? (['TECHNICAL', 'COMMERCIAL'] as const).map((part) => ({ rfq: r, part }))
    : [{ rfq: r, part: null }];
}

/**
 * The vendor's RFQs (external users): only the RFQs issued to its own vendor
 * (the server filters). Each row leads to the next step — acknowledge an
 * issued RFQ, respond to an acknowledged one, or view a submitted response.
 */
@Component({
  selector: 'app-vendor-rfq-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ColumnSettingsComponent, DatePipe, NgTemplateOutlet, MatButtonModule, MatButtonToggleModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatPaginatorModule, MatTableModule, MatTooltipModule,
  ],
  templateUrl: './vendor-rfq-list.component.html',
  styleUrls: [
    '../../../material-requisition/material-requisition-list/material-requisition-list.component.scss',
    '../../rfq-list/rfq-list.component.scss',
    './vendor-rfq-list.component.scss',
  ],
})
export class VendorRfqListComponent {
  private readonly service = inject(RfqService);
  private readonly router = inject(Router);
  /** 'submit' = "Submit Quotation": acknowledged RFQs only, opened on the Commercial Terms tab. */
  protected readonly submitMode = inject(ActivatedRoute).snapshot.data['vendorListMode'] === 'submit';
  private readonly access = inject(VendorRfqAccessService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  /** Column choices and the view are remembered separately for Requests for Quotation and Submit Quotation. */
  private readonly storagePrefix = this.submitMode ? 'pm_vendor_submit_quotation' : 'pm_vendor_rfqs';
  protected readonly columns = new ColumnSettings(VENDOR_RFQ_COLUMNS, `${this.storagePrefix}_columns`, DEFAULT_HIDDEN);
  protected readonly view = signal<VendorListView>(this.loadView());
  /** The data columns of the current view (Bid Type only in the individual view). */
  protected readonly dataColumns = computed(() => VENDOR_RFQ_COLUMNS.filter((c) => c.key !== 'action' && (this.view() === 'bids' || !BIDS_VIEW_ONLY.has(c.key))));
  protected readonly bidsViewColumns = computed(() => this.columns.displayed());
  protected readonly groupedColumns = computed(() => ['expand', ...this.columns.displayed().filter((k) => !BIDS_VIEW_ONLY.has(k))]);
  protected readonly bidColumns = ['bid', 'bidStatus', 'bidAction'];
  /** RFQs opened in the grouped view. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly skeletonRows = Array.from({ length: 5 });
  protected readonly summary = this.access.summary;

  protected readonly rows = signal<RfqListItem[]>([]);
  /**
   * The rows shown: a two-part RFQ is split into its Technical Bid and its
   * Commercial Bid (as in the buyer's Bids), each opening that bid.
   */
  protected readonly displayRows = computed<VendorRfqRow[]>(() => this.rows().flatMap((r) => bidRowsOf(r).map((b): VendorRfqRow => ({ ...r, part: b.part }))));
  protected partLabel(row: { part: RfqBidPart | null }): string { return row.part ? RFQ_BID_PART_LABELS[row.part] : ''; }
  protected readonly bidRowsOf = bidRowsOf;

  protected setView(view: VendorListView): void {
    this.view.set(view);
    try { localStorage.setItem(`${this.storagePrefix}_view`, view); } catch { /* storage unavailable */ }
  }

  private loadView(): VendorListView {
    try { return localStorage.getItem(`${this.storagePrefix}_view`) === 'grouped' ? 'grouped' : 'bids'; } catch { return 'bids'; }
  }

  protected isExpanded(id: string): boolean { return this.expanded().has(id); }
  protected toggleExpand(id: string, event?: Event): void {
    event?.stopPropagation();
    this.expanded.update((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  protected expandAll(open: boolean): void { this.expanded.set(open ? new Set(this.rows().map((r) => r.id)) : new Set()); }
  protected readonly allExpanded = computed(() => this.rows().length > 0 && this.rows().every((r) => this.expanded().has(r.id)));

  // ── Separate steps: acknowledging is per RFQ, quoting is per bid ──

  /** The RFQ can be acknowledged (Requests for Quotation only — on Submit Quotation acknowledging is skipped). */
  protected canAcknowledge(row: RfqListItem): boolean {
    return !this.submitMode && row.status === 'ISSUED' && row.myStatus === 'ISSUED';
  }

  protected acknowledge(row: RfqListItem, event?: Event): void {
    event?.stopPropagation();
    void this.router.navigate(['/vendor-rfqs', row.id, 'acknowledge']);
  }

  protected bidAction(row: RfqListItem): BidAction { return bidActionOf(row); }

  /** Submit Quotation (or View, once submitted) for one bid. */
  protected openBid(bid: VendorBidRow, event?: Event): void {
    event?.stopPropagation();
    const extras = bid.part ? { queryParams: { part: bid.part.toLowerCase() } } : {};
    const quoting = this.submitMode || bidActionOf(bid.rfq).edit;
    void this.router.navigate(quoting ? ['/submit-quotations', bid.rfq.id] : ['/vendor-rfqs', bid.rfq.id], extras);
  }

  /** The PDF of one bid: the Technical or Commercial Bid of a two-part RFQ, the whole RFQ otherwise. */
  protected async downloadBidPdf(bid: VendorBidRow, event?: Event): Promise<void> {
    await this.downloadPdf(bid.rfq, event, bid.part === 'BUDGETARY' ? null : bid.part);
  }
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly stage = signal<Stage>('all');
  /** Revisions replaced by a newer one are hidden by default (they can no longer be quoted on). */
  protected readonly showSuperseded = signal(false);
  protected readonly search = signal('');

  protected readonly hasFilters = computed(() => this.stage() !== 'all' || !!this.search());

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  constructor() {
    this.reload$.pipe(
      switchMap(() => {
        this.loading.set(true);
        this.error.set(null);
        const stage = this.stage();
        return this.service.getRfqs({
          page: this.page() + 1,
          limit: this.pageSize(),
          sortBy: 'bidClosingDate',
          sortOrder: 'ASC',
          search: this.search() || undefined,
          vendorStatus: this.statusesFor(stage),
          forQuotation: this.submitMode || undefined,
          includeSuperseded: this.showSuperseded() || undefined,
        }).pipe(
          tap((res) => {
            this.rows.set(res.data?.items ?? []);
            this.total.set(res.data?.total ?? 0);
            this.loading.set(false);
          }),
          catchError((err: HttpErrorResponse) => {
            this.error.set(err?.status === 403
              ? 'Your account cannot view Requests for Quotation.'
              : 'Unable to load your Requests for Quotation. Please try again.');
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
    this.access.refresh();
  }

  protected refresh(): void {
    this.reload$.next();
    this.access.refresh();
  }

  /** The vendor statuses of a stage. On Submit Quotation, "Quotation due" includes the RFQs not acknowledged (acknowledgement is optional). */
  private statusesFor(stage: Stage): RfqVendorStatus[] | undefined {
    if (stage === 'all') return undefined;
    return this.submitMode && stage === 'ACKNOWLEDGED' ? ['ISSUED', 'ACKNOWLEDGED'] : [stage];
  }

  /** Opens the Technical or the Commercial Bid of a two-part RFQ. */
  private partQuery(row: RfqListItem): { queryParams?: { part: string } } {
    const part = (row as VendorRfqRow).part;
    return part ? { queryParams: { part: part.toLowerCase() } } : {};
  }

  /** Show / Hide Superseded: filtered by the API (default hidden). */
  protected setShowSuperseded(show: boolean): void {
    this.showSuperseded.set(show);
    this.page.set(0);
    this.reload$.next();
  }

  protected setStage(stage: Stage): void {
    this.stage.set(stage);
    this.page.set(0);
    this.reload$.next();
  }

  protected onSearch(event: Event): void { this.search$.next((event.target as HTMLInputElement).value.trim()); }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.reload$.next();
  }

  protected open(row: RfqListItem, event?: Event): void {
    event?.stopPropagation();
    if (this.submitMode) {
      void this.router.navigate(['/submit-quotations', row.id], this.partQuery(row));
      return;
    }
    if (row.myStatus === 'ISSUED' || row.myStatus === 'DECLINED') {
      void this.router.navigate(['/vendor-rfqs', row.id, 'acknowledge']);
    } else {
      void this.router.navigate(['/vendor-rfqs', row.id], this.partQuery(row));
    }
  }

protected readonly downloading = signal<string | null>(null);

  protected canDownload(status: RfqStatus | null | undefined): boolean { return canDownloadRfqPdf(status); }

  /** Downloads the RFQ as a PDF. */
  protected async downloadPdf(rfq: { id: string; rfqNumber: string; revisionNo: number }, event?: Event, part: 'TECHNICAL' | 'COMMERCIAL' | null = null): Promise<void> {
    event?.stopPropagation();
    if (this.downloading()) return;
    const content = await RfqPdfDialogComponent.choose(this.dialog, rfq);
    if (!content) return;
    this.downloading.set(part ? `${rfq.id}:${part}` : rfq.id);
    try {
      await this.service.downloadPdf(rfq, null, content, part);
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.downloading.set(null);
    }
  }

  protected statusLabel(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected myStatusLabel(s: RfqVendorStatus | null): string { return s ? RFQ_VENDOR_STATUS_LABELS[s] : '—'; }
  protected myStatusClass(s: RfqVendorStatus | null): string { return `vl-vs vl-vs--${(s ?? 'issued').toLowerCase()}`; }
  protected statusHint(s: RfqStatus): string { return RFQ_STATUS_HINTS[s]; }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }

  protected closingSoon(row: RfqListItem): boolean {
    if (!row.bidClosingDate || row.status !== 'ISSUED' || !['ISSUED', 'ACKNOWLEDGED'].includes(row.myStatus ?? '')) return false;
    return (new Date(row.bidClosingDate).getTime() - Date.now()) / 86_400_000 <= 3;
  }
}

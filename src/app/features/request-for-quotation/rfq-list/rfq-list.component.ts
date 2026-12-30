import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, lastValueFrom, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PermissionService } from '../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../core/rbac/permissions.const';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { RfqPdfDialogComponent } from '../components/rfq-pdf-dialog/rfq-pdf-dialog.component';
import { RfqService } from '../services/rfq.service';
import { ColumnDef, ColumnSettings } from '../../../shared/components/column-settings/column-settings';
import { ColumnSettingsComponent } from '../../../shared/components/column-settings/column-settings.component';
import {
  RFQ_NDA_LABELS, RFQ_STATUS_HINTS, RFQ_STATUS_LABELS, RfqListItem, RfqSortField, RfqStatus, rfqStatusLabel,
} from '../models/rfq.model';
import { canDownloadRfqPdf, pdfErrorMessage } from '../models/rfq-pdf';

// One compact two-line row per RFQ (its latest revision), made for projects with hundreds of RFQs.
// No project column: the list holds the active project's RFQs only (chosen in the header). The
// tracking ID and the other details stay in the RFQ itself.
/** Columns of the list; Column Settings shows or hides the optional ones (remembered in this browser). */
const COLUMN_DEFS: ColumnDef[] = [
  { key: 'rfq', label: 'RFQ', alwaysVisible: true },
  { key: 'project', label: 'Project' },
  { key: 'client', label: 'Client' },
  { key: 'requisitions', label: 'Material Requisitions' },
  { key: 'rfqType', label: 'RFQ Type' },
  { key: 'vendors', label: 'Vendors · Items' },
  { key: 'issueDate', label: 'Issue Date' },
  { key: 'bidClosingDate', label: 'Bid Closing' },
  { key: 'status', label: 'Status', alwaysVisible: true },
  { key: 'trackingId', label: 'Tracking ID' },
  { key: 'createdBy', label: 'Created By' },
  { key: 'createdAt', label: 'Created' },
  { key: 'updatedAt', label: 'Updated' },
  { key: 'actions', label: 'Actions', alwaysVisible: true },
];
const DEFAULT_HIDDEN = ['project', 'client', 'requisitions', 'rfqType', 'issueDate', 'trackingId', 'createdBy', 'updatedAt'];

/**
 * Requests for Quotation: one row per RFQ, showing its latest revision. The
 * RFQ number opens its Revision History.
 */
@Component({
  selector: 'app-rfq-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ColumnSettingsComponent, DatePipe, MatButtonModule, MatButtonToggleModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule,
    MatPaginatorModule, MatSelectModule, MatSortModule, MatTableModule, MatToolbarModule, MatTooltipModule,
  ],
  templateUrl: './rfq-list.component.html',
  styleUrls: [
    '../../material-requisition/material-requisition-list/material-requisition-list.component.scss',
    './rfq-list.component.scss',
  ],
})
export class RfqListComponent {
  private readonly service = inject(RfqService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly permissionService = inject(PermissionService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly PERMISSIONS = PERMISSIONS;
  protected readonly columns = new ColumnSettings(COLUMN_DEFS, 'pm_rfq_list_columns', DEFAULT_HIDDEN);
  protected typeLabel(r: RfqListItem): string { return r.ndaScope ? RFQ_NDA_LABELS[r.ndaScope] : '—'; }
  protected mrNumbers(r: RfqListItem): string { return r.requisitions.map((q) => q.mrNumber).join(', ') || '—'; }
  protected readonly trackRow = (_: number, row: RfqListItem): string => row.id;
  protected readonly statusOptions = (Object.keys(RFQ_STATUS_LABELS) as RfqStatus[]).map((value) => ({
    value, label: RFQ_STATUS_LABELS[value], hint: RFQ_STATUS_HINTS[value],
  }));
  protected readonly skeletonRows = Array.from({ length: 6 });

  protected readonly rows = signal<RfqListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly sortBy = signal<RfqSortField>('createdAt');
  protected readonly sortDirection = signal<'asc' | 'desc'>('desc');
  protected readonly search = signal('');
  protected readonly status = signal<RfqStatus | null>(null);
  /** Superseded revisions are hidden by default. */
  protected readonly showSuperseded = signal(false);

  /** "Bright Supplies, ABC Engineering +2" — the first two vendors and how many more. */
  protected vendorSummary(r: RfqListItem): string {
    const names = r.vendorNames ?? [];
    if (!names.length) return r.vendorCount ? `${r.vendorCount} vendor${r.vendorCount === 1 ? '' : 's'}` : 'No vendors';
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
  }

  protected readonly hasFilters = computed(() => !!(this.search() || this.status()));
  protected readonly canManage = computed(() => this.permissionService.hasPermission(PERMISSIONS.RFQ_MANAGE));

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  constructor() {
    this.reload$.pipe(
      switchMap(() => {
        this.loading.set(true);
        this.error.set(null);
        return this.service.getRfqs({
          page: this.page() + 1,
          limit: this.pageSize(),
          sortBy: this.sortBy(),
          sortOrder: this.sortDirection() === 'asc' ? 'ASC' : 'DESC',
          search: this.search() || undefined,
          status: this.status() ?? undefined,
          includeSuperseded: this.showSuperseded() || undefined,
        }).pipe(
          tap((res) => {
            this.rows.set(res.data?.items ?? []);
            this.total.set(res.data?.total ?? 0);
            this.loading.set(false);
          }),
          catchError((err: HttpErrorResponse) => {
            this.error.set(err?.status === 403
              ? 'You do not have permission to view Requests for Quotation.'
              : 'Unable to load Requests for Quotation. Please try again.');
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

  protected setStatus(status: RfqStatus | null): void {
    this.status.set(status);
    this.page.set(0);
    this.reload$.next();
  }

  /** Show / Hide Superseded: filtered by the API (default hidden). */
  protected setShowSuperseded(show: boolean): void {
    this.showSuperseded.set(show);
    this.page.set(0);
    this.reload$.next();
  }

  protected onSort(sort: Sort): void {
    this.sortBy.set((sort.active || 'createdAt') as RfqSortField);
    this.sortDirection.set(sort.direction || 'desc');
    this.reload$.next();
  }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.reload$.next();
  }

  protected create(): void { void this.router.navigate(['/rfqs/create']); }

  protected view(row: RfqListItem, event?: Event): void {
    event?.stopPropagation();
    void this.router.navigate(['/rfqs', row.id]);
  }

  /** The RFQ number opens the Revision History. */
  protected history(row: RfqListItem, event: Event): void {
    event.stopPropagation();
    void this.router.navigate(['/rfqs', row.id, 'history']);
  }

  protected edit(row: RfqListItem, event: Event): void {
    event.stopPropagation();
    void this.router.navigate(['/rfqs', row.id, 'edit']);
  }

  protected async remove(row: RfqListItem, event: Event): Promise<void> {
    event.stopPropagation();
    const data: ConfirmDialogData = {
      title: `Delete RFQ ${row.rfqNumber}?`,
      message: 'The draft RFQ is deleted and its quantities are open again for another RFQ.',
      confirmText: 'Delete', cancelText: 'Keep', color: 'warn', icon: 'delete',
    };
    const ok = await lastValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '440px' }).afterClosed());
    if (!ok) return;
    try {
      await lastValueFrom(this.service.delete(row.id));
      this.snack.open(`RFQ ${row.rfqNumber} deleted`, 'OK', { duration: 3000 });
      this.reload$.next();
    } catch (err) {
      const m = (err as HttpErrorResponse)?.error?.message;
      this.snack.open(typeof m === 'string' ? m : 'Unable to delete the RFQ.', 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    }
  }

protected readonly downloading = signal<string | null>(null);

  protected canDownload(status: RfqStatus | null | undefined): boolean { return canDownloadRfqPdf(status); }

  /** Downloads the RFQ as a PDF. */
  protected async downloadPdf(rfq: { id: string; rfqNumber: string; revisionNo: number }, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (this.downloading()) return;
    const content = await RfqPdfDialogComponent.choose(this.dialog, rfq);
    if (!content) return;
    this.downloading.set(rfq.id);
    try {
      await this.service.downloadPdf(rfq, null, content);
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.downloading.set(null);
    }
  }

  protected statusLabel(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusHint(s: RfqStatus): string { return RFQ_STATUS_HINTS[s]; }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }

  protected closingSoon(row: RfqListItem): boolean {
    if (!row.bidClosingDate || row.status !== 'ISSUED') return false;
    const days = (new Date(row.bidClosingDate).getTime() - Date.now()) / 86_400_000;
    return days <= 3;
  }
}

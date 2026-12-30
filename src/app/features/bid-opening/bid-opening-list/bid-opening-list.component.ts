import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, firstValueFrom, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { BidOpeningService } from '../services/bid-opening.service';
import { ColumnDef, ColumnSettings } from '../../../shared/components/column-settings/column-settings';
import { ColumnSettingsComponent } from '../../../shared/components/column-settings/column-settings.component';
import {
  BidOpeningItem, BidOpeningSortField, BidOpeningStage, BidPasswordStatus, STAGE_LABELS, STAGE_OPTIONS, bidOpeningError, rfqLabel,
} from '../models/bid-opening.model';
import { ValidateUserDialogComponent } from '../components/validate-user-dialog/validate-user-dialog.component';
import { parseIsoDate, toIsoDate } from '../../project/services/project.mapper';

/**
 * Bid Opening — the sealed-bid RFQs of the projects where the signed-in user
 * is an authorized bid opener (internal staff or external BidOpener). The API
 * decides the list; no prices are shown here.
 */
/** Columns of the list; Column Settings shows or hides the optional ones (remembered in this browser). */
const COLUMN_DEFS: ColumnDef[] = [
  { key: 'rfq', label: 'RFQ', alwaysVisible: true },
  { key: 'project', label: 'Project' },
  { key: 'issuedAt', label: 'Issued' },
  { key: 'closing', label: 'Bid Closing' },
  { key: 'rfqStatus', label: 'RFQ Status' },
  { key: 'responses', label: 'Quotations' },
  { key: 'authorizations', label: 'Authorizations' },
  { key: 'stage', label: 'Status', alwaysVisible: true },
  { key: 'openedAt', label: 'Opened On' },
  { key: 'actions', label: 'Actions', alwaysVisible: true },
];
const DEFAULT_HIDDEN = ['issuedAt', 'rfqStatus', 'openedAt'];

@Component({
  selector: 'app-bid-opening-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ColumnSettingsComponent,
    DatePipe, MatToolbarModule, MatButtonModule, MatIconModule, MatTooltipModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatTableModule, MatSortModule, MatPaginatorModule, MatDatepickerModule, MatNativeDateModule,
  ],
  templateUrl: './bid-opening-list.component.html',
  styleUrls: ['../../user-project-mapping/user-project-mapping.component.scss', './bid-opening-list.component.scss'],
})
export class BidOpeningListComponent {
  private readonly api = inject(BidOpeningService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  protected rfqStatusText(s: string): string { return s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '—'; }
  protected stageLabel(stage: BidOpeningStage): string { return STAGE_LABELS[stage] ?? stage; }
  protected readonly stageOptions = STAGE_OPTIONS;
  protected readonly rfqLabel = rfqLabel;
  protected readonly columns = new ColumnSettings(COLUMN_DEFS, 'pm_bid_opening_list_columns', DEFAULT_HIDDEN);

  protected readonly items = signal<BidOpeningItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(20);
  protected readonly sortBy = signal<BidOpeningSortField>('bidClosingDate');
  protected readonly sortDirection = signal<'asc' | 'desc'>('desc');
  protected readonly searchTerm = signal('');
  protected readonly stage = signal<BidOpeningStage | 'ALL'>('ALL');
  protected readonly closingFrom = signal<string>('');
  protected readonly closingTo = signal<string>('');
  protected readonly password = signal<BidPasswordStatus | null>(null);

  protected readonly hasActiveFilters = computed(() => !!this.searchTerm() || this.stage() !== 'ALL' || !!this.closingFrom() || !!this.closingTo());
  protected readonly isEmpty = computed(() => !this.loading() && !this.error() && !this.items().length);
  protected readonly closingFromDate = computed(() => parseIsoDate(this.closingFrom()));
  protected readonly closingToDate = computed(() => parseIsoDate(this.closingTo()));

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.reload$.pipe(
      tap(() => { this.loading.set(true); this.error.set(null); }),
      switchMap(() => this.api.list({
        page: this.page(), limit: this.pageSize(), sortBy: this.sortBy(), sortOrder: this.sortDirection() === 'asc' ? 'ASC' : 'DESC',
        search: this.searchTerm() || undefined, stage: this.stage(), closingFrom: this.closingFrom() || undefined, closingTo: this.closingTo() || undefined,
      }).pipe(catchError((err) => { this.error.set(bidOpeningError(err, 'Unable to load the bid openings.')); return of(null); }))),
      takeUntilDestroyed(destroyRef),
    ).subscribe((res) => {
      this.loading.set(false);
      if (!res) return;
      this.items.set(res.data.items);
      this.total.set(res.data.total);
    });
    this.search$.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(destroyRef)).subscribe((term) => {
      this.searchTerm.set(term);
      this.page.set(1);
      this.reload$.next();
    });
    this.reload$.next();
    void this.loadPassword();
  }

  protected refresh(): void { this.reload$.next(); void this.loadPassword(); }
  protected onSearch(e: Event): void { this.search$.next((e.target as HTMLInputElement).value.trim()); }
  protected clearSearch(): void { this.search$.next(''); }
  protected onStage(value: BidOpeningStage | 'ALL'): void { this.stage.set(value); this.page.set(1); this.reload$.next(); }
  protected onClosingFrom(d: Date | null): void { this.closingFrom.set(d ? toIsoDate(d) : ''); this.page.set(1); this.reload$.next(); }
  protected onClosingTo(d: Date | null): void { this.closingTo.set(d ? toIsoDate(d) : ''); this.page.set(1); this.reload$.next(); }

  protected resetFilters(): void {
    this.searchTerm.set('');
    this.stage.set('ALL');
    this.closingFrom.set('');
    this.closingTo.set('');
    this.page.set(1);
    this.reload$.next();
  }

  protected onSort(s: Sort): void {
    this.sortBy.set((s.active || 'bidClosingDate') as BidOpeningSortField);
    this.sortDirection.set(s.direction === 'asc' ? 'asc' : 'desc');
    this.reload$.next();
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.pageSize.set(e.pageSize);
    this.reload$.next();
  }

  protected open(item: BidOpeningItem): void { void this.router.navigate(['/bid-opening', item.rfqId]); }

  /** Validate User — once; afterwards the user authorizes with their sign-in password. */
  protected validateUser(): void {
    this.dialog.open(ValidateUserDialogComponent, { width: '520px', maxWidth: '95vw', disableClose: true })
      .afterClosed().subscribe((done) => { if (done) void this.loadPassword(); });
  }

  private async loadPassword(): Promise<void> {
    try {
      this.password.set((await firstValueFrom(this.api.passwordStatus())).data);
    } catch {
      // Not an authorized bid opener of any project: the list explains it.
      this.password.set(null);
    }
  }
}

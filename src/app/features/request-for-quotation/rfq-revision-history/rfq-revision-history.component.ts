import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PermissionService } from '../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../core/rbac/permissions.const';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { RfqPdfDialogComponent } from '../components/rfq-pdf-dialog/rfq-pdf-dialog.component';
import { RfqService } from '../services/rfq.service';
import { RFQ_STATUS_HINTS, RfqListItem, RfqRevisionHistory, RfqStatus, rfqStatusLabel } from '../models/rfq.model';
import { canDownloadRfqPdf, pdfErrorMessage } from '../models/rfq-pdf';

const COLUMNS = ['revisionNo', 'subject', 'project', 'issueDate', 'bidClosingDate', 'vendors', 'status', 'actions'];

/**
 * Revision History of one RFQ: every revision, newest first. Older revisions
 * can only be viewed and downloaded; the latest one can also be edited
 * (subject to its status) and revised with New Version.
 */
@Component({
  selector: 'app-rfq-revision-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatChipsModule, MatIconModule, MatProgressSpinnerModule, MatTableModule, MatTooltipModule],
  templateUrl: './rfq-revision-history.component.html',
  styleUrls: [
    '../../material-requisition/material-requisition-list/material-requisition-list.component.scss',
    '../rfq-list/rfq-list.component.scss',
    './rfq-revision-history.component.scss',
  ],
})
export class RfqRevisionHistoryComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(RfqService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly permissions = inject(PermissionService);

  protected readonly columns = COLUMNS;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly history = signal<RfqRevisionHistory | null>(null);
  protected readonly working = signal<string | null>(null);

  protected readonly canManage = computed(() => this.permissions.hasPermission(PERMISSIONS.RFQ_MANAGE));
  protected readonly latest = computed(() => this.history()?.revisions.find((r) => r.id === this.history()?.latestRevisionId) ?? null);

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.loading.set(true);
    try {
      this.history.set((await lastValueFrom(this.service.getRevisionHistory(id))).data);
    } catch (err) {
      const e = err as HttpErrorResponse;
      this.error.set(e?.status === 404 ? 'This RFQ was not found.' : this.messageOf(err, 'Unable to load the revision history.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected isLatest(r: RfqListItem): boolean {
    return r.id === this.history()?.latestRevisionId;
  }

  /** Edit: the latest revision only — while a draft, or (compliance only) while issued. */
  protected canEdit(r: RfqListItem): boolean {
    return this.canManage() && this.isLatest(r) && (r.status === 'DRAFT' || r.status === 'ISSUED');
  }

  protected canRevise(r: RfqListItem): boolean {
    return this.canManage() && this.isLatest(r) && !!this.history()?.canCreateRevision;
  }

  protected canDownload(status: RfqStatus): boolean { return canDownloadRfqPdf(status); }

  protected view(r: RfqListItem): void { void this.router.navigate(['/rfqs', r.id]); }
  protected edit(r: RfqListItem, event?: Event): void {
    event?.stopPropagation();
    void this.router.navigate(['/rfqs', r.id, 'edit']);
  }
  protected backToList(): void { void this.router.navigate(['/rfqs']); }

  protected async download(r: RfqListItem, event: Event): Promise<void> {
    event.stopPropagation();
    const content = await RfqPdfDialogComponent.choose(this.dialog, r);
    if (!content) return;
    this.working.set(r.id);
    try {
      await this.service.downloadPdf(r, null, content);
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.working.set(null);
    }
  }

  protected async newVersion(r: RfqListItem, event?: Event): Promise<void> {
    event?.stopPropagation();
    const data: ConfirmDialogData = {
      title: `Create Rev ${r.revisionNo + 1} of RFQ ${r.rfqNumber}?`,
      message: `A draft copy of Rev ${r.revisionNo} is created — package, items, documents and vendors. Edit it and issue it to the vendors; Rev ${r.revisionNo} becomes read-only history once Rev ${r.revisionNo + 1} is issued.`,
      confirmText: 'Create New Version',
      icon: 'library_add',
    };
    if (!(await lastValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()))) return;
    this.working.set(r.id);
    try {
      const created = (await lastValueFrom(this.service.createRevision(r.id))).data;
      this.snack.open(`Rev ${created.revisionNo} created as a draft`, 'OK', { duration: 3500 });
      void this.router.navigate(['/rfqs', created.id, 'edit']);
    } catch (err) {
      this.snack.open(this.messageOf(err, 'Unable to create the new version.'), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    } finally {
      this.working.set(null);
    }
  }

  protected statusLabel(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusHint(s: RfqStatus): string { return RFQ_STATUS_HINTS[s]; }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }

  private messageOf(err: unknown, fallback: string): string {
    const m = (err as HttpErrorResponse)?.error?.message;
    if (Array.isArray(m)) return m.join(' ');
    return typeof m === 'string' && m ? m : fallback;
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { RFQ_NDA_LABELS, RfqNdaScope, RfqStatus, rfqStatusLabel } from '../../request-for-quotation/models/rfq.model';
import { pdfErrorMessage } from '../../request-for-quotation/models/rfq-pdf';
import { BID_TYPE_LABELS, BidRecord, BidRevision, BidRfqDetail, BidStage, BidType, SEND_LABELS, bidStageTone } from '../models/bid.model';
import { BidService } from '../services/bid.service';

/**
 * One RFQ's bids, grouped by revision (newest first). Each revision row
 * expands to its own bid records — a Technical and Commercial RFQ shows a
 * Technical (unpriced) and a Commercial (priced) record per vendor — with the
 * next step: Send for Evaluation, Initiate Bid Opening (sealed commercial
 * bids) or Export PDF. Revisions are never mixed.
 */
@Component({
  selector: 'app-bid-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatChipsModule, MatIconModule, MatMenuModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './bid-detail.component.html',
  styleUrls: [
    '../../material-requisition/material-requisition-list/material-requisition-list.component.scss',
    '../../request-for-quotation/rfq-list/rfq-list.component.scss',
    './bid-detail.component.scss',
  ],
})
export class BidDetailComponent {
  private readonly service = inject(BidService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly detail = signal<BidRfqDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** Revisions shown expanded (by rfqId): the current one to start with. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** The bid record an action is running on. */
  protected readonly working = signal<string | null>(null);

  protected readonly bidTotal = computed(() => (this.detail()?.revisions ?? []).reduce((n, r) => n + r.bids.length, 0));

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      const id = p.get('rfqId');
      if (id) void this.load(id, true);
    });
  }

  private async load(rfqId: string, first = false): Promise<void> {
    this.loading.set(first);
    this.error.set(null);
    try {
      const res = await lastValueFrom(this.service.detail(rfqId));
      this.apply(res.data ?? null, first);
    } catch (err) {
      const status = (err as HttpErrorResponse)?.status;
      this.error.set(status === 404 ? 'This RFQ was not found in the current project.'
        : status === 403 ? 'You do not have permission to view these bids.' : 'Unable to load the bids. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  private apply(detail: BidRfqDetail | null, first: boolean): void {
    this.detail.set(detail);
    if (first && detail?.revisions.length) {
      const open = detail.revisions.find((r) => r.current) ?? detail.revisions[0];
      this.expanded.set(new Set([open.rfqId]));
    }
  }

  protected reload(): void {
    const d = this.detail();
    if (d) void this.load(d.rfqId);
  }

  protected isOpen(rev: BidRevision): boolean { return this.expanded().has(rev.rfqId); }
  protected toggle(rev: BidRevision): void {
    const next = new Set(this.expanded());
    if (next.has(rev.rfqId)) next.delete(rev.rfqId); else next.add(rev.rfqId);
    this.expanded.set(next);
  }
  protected expandAll(open: boolean): void {
    this.expanded.set(new Set(open ? (this.detail()?.revisions ?? []).map((r) => r.rfqId) : []));
  }

  protected async send(bid: BidRecord): Promise<void> {
    const ok = await lastValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: SEND_LABELS[bid.bidType],
        message: `Send bid ${bid.bidNumber} of ${bid.vendorName} (${BID_TYPE_LABELS[bid.bidType]}) for evaluation?`,
        confirmText: 'Send', icon: 'send', color: 'primary',
      },
      width: '440px', maxWidth: '95vw',
    }).afterClosed());
    if (!ok) return;
    this.working.set(bid.id);
    try {
      const res = await lastValueFrom(this.service.sendForEvaluation(bid.id));
      this.apply(res.data ?? null, false);
      this.snack.open(`Bid ${bid.bidNumber} sent for evaluation`, 'Close', { duration: 3500 });
    } catch (err) {
      const m = (err as HttpErrorResponse)?.error?.message;
      this.snack.open(m ? (Array.isArray(m) ? m.join(' ') : m) : 'Unable to send the bid. Please try again.', 'Close',
        { duration: 6000, panelClass: ['error-snackbar'] });
      this.reload();
    } finally {
      this.working.set(null);
    }
  }

  /** Sealed commercial bids: the existing Bid Opening (all three authorizers) releases the prices. */
  protected initiateBidOpening(rev: BidRevision): void { void this.router.navigate(['/bid-opening', rev.rfqId]); }

  protected async exportPdf(bid: BidRecord, rev: BidRevision): Promise<void> {
    const d = this.detail();
    if (!d) return;
    this.working.set(bid.id);
    try {
      await this.service.downloadPdf(bid, { rfqNumber: d.rfqNumber, revisionNo: rev.revisionNo });
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    } finally {
      this.working.set(null);
    }
  }

  protected viewRfq(rev: BidRevision): void { void this.router.navigate(['/rfqs', rev.rfqId]); }
  protected back(): void { void this.router.navigate(['/bids']); }

  protected needsOpening(rev: BidRevision): boolean { return rev.bids.some((b) => b.needsBidOpening); }
  protected countOf(rev: BidRevision, type: BidType): number { return rev.bids.filter((b) => b.bidType === type).length; }
  protected typeLabel(v: RfqNdaScope | null): string { return v ? RFQ_NDA_LABELS[v] : 'Commercial'; }
  protected bidTypeLabel(t: BidType): string { return BID_TYPE_LABELS[t]; }
  protected sendLabel(t: BidType): string { return SEND_LABELS[t]; }
  protected statusText(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }
  protected stageClass(stage: BidStage): string { return `bd-stage bd-stage--${bidStageTone(stage)}`; }
}

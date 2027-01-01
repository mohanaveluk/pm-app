import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { pdfErrorMessage } from '../../../request-for-quotation/models/rfq-pdf';
import { BID_TYPE_LABELS, BidRecord, BidRevision, BidRfqDetail, BidStage, BidType, SEND_LABELS, bidStageTone } from '../../models/bid.model';
import { BidService } from '../../services/bid.service';

/**
 * The bid records of one RFQ revision (Technical / Commercial / Budgetary,
 * priced or unpriced) with their actions: Send for Evaluation, Initiate Bid
 * Opening (sealed commercial bids) and Export PDF. Used under each revision in
 * Bids and in the RFQ's Revision History. What is allowed comes from the API.
 */
@Component({
  selector: 'app-bid-records-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './bid-records-table.component.html',
  styleUrl: './bid-records-table.component.scss',
})
export class BidRecordsTableComponent {
  private readonly service = inject(BidService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  readonly revision = input.required<BidRevision>();
  readonly rfqNumber = input.required<string>();
  /** The RFQ's bids after an action (the API returns them all); the parent replaces its copy. */
  readonly changed = output<BidRfqDetail>();
  /** The action failed: the parent reloads. */
  readonly stale = output<void>();

  /** The bid record an action is running on. */
  protected readonly working = signal<string | null>(null);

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
      if (res.data) this.changed.emit(res.data);
      this.snack.open(`Bid ${bid.bidNumber} sent for evaluation`, 'Close', { duration: 3500 });
    } catch (err) {
      const m = (err as HttpErrorResponse)?.error?.message;
      this.snack.open(m ? (Array.isArray(m) ? m.join(' ') : m) : 'Unable to send the bid. Please try again.', 'Close',
        { duration: 6000, panelClass: ['error-snackbar'] });
      this.stale.emit();
    } finally {
      this.working.set(null);
    }
  }

  /** Sealed commercial bids: the existing Bid Opening (all three authorizers) releases the prices. */
  protected initiateBidOpening(): void { void this.router.navigate(['/bid-opening', this.revision().rfqId]); }

  protected async exportPdf(bid: BidRecord): Promise<void> {
    this.working.set(bid.id);
    try {
      await this.service.downloadPdf(bid, { rfqNumber: this.rfqNumber(), revisionNo: this.revision().revisionNo });
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    } finally {
      this.working.set(null);
    }
  }

  protected bidTypeLabel(t: BidType): string { return BID_TYPE_LABELS[t]; }
  protected sendLabel(t: BidType): string { return SEND_LABELS[t]; }
  protected stageClass(stage: BidStage): string { return `bd-stage bd-stage--${bidStageTone(stage)}`; }
}

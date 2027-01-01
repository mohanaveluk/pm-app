import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RFQ_NDA_LABELS, RfqNdaScope, RfqStatus, rfqStatusLabel } from '../../request-for-quotation/models/rfq.model';
import { BidRevision, BidRfqDetail, BidType } from '../models/bid.model';
import { BidRecordsTableComponent } from '../components/bid-records-table/bid-records-table.component';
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
  imports: [BidRecordsTableComponent, DatePipe, MatButtonModule, MatChipsModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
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
  private readonly destroyRef = inject(DestroyRef);

  protected readonly detail = signal<BidRfqDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** Revisions shown expanded (by rfqId): the current one to start with. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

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

  /** A bid action returned the RFQ's bids: show them (the expanded revisions stay open). */
  protected onChanged(detail: BidRfqDetail): void { this.apply(detail, false); }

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

  /** Sealed commercial bids: the existing Bid Opening (all three authorizers) releases the prices. */
  protected initiateBidOpening(rev: BidRevision): void { void this.router.navigate(['/bid-opening', rev.rfqId]); }

  protected viewRfq(rev: BidRevision): void { void this.router.navigate(['/rfqs', rev.rfqId]); }
  protected back(): void { void this.router.navigate(['/bids']); }

  protected needsOpening(rev: BidRevision): boolean { return rev.bids.some((b) => b.needsBidOpening); }
  protected countOf(rev: BidRevision, type: BidType): number { return rev.bids.filter((b) => b.bidType === type).length; }
  protected typeLabel(v: RfqNdaScope | null): string { return v ? RFQ_NDA_LABELS[v] : 'Commercial'; }
  protected statusText(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }
}

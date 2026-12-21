import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqService } from '../../services/rfq.service';
import { Rfq, RfqShareRecipient, RfqShareResult, RfqVendorResponse } from '../../models/rfq.model';

export interface RfqShareDrawerData {
  rfq: Rfq;
  response: RfqVendorResponse;
}

/**
 * "Share Response": a right-hand drawer to send one vendor's response to the
 * RFQ's material requisition users (requesters, reviewers, approvers). The
 * response is shown read-only. Prices are left out unless "Include Price
 * Information" is ticked — the API applies the same rule, so the choice here
 * is never the only guard.
 */
@Component({
  selector: 'app-rfq-share-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, DecimalPipe, MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressSpinnerModule, MatTooltipModule,
  ],
  templateUrl: './rfq-share-drawer.component.html',
  styleUrls: ['../rfq-grid.shared.scss', './rfq-share-drawer.component.scss'],
})
export class RfqShareDrawerComponent implements OnInit {
  private readonly service = inject(RfqService);
  private readonly snack = inject(MatSnackBar);
  private readonly ref = inject(MatDialogRef<RfqShareDrawerComponent, RfqShareResult | null>);
  protected readonly data = inject<RfqShareDrawerData>(MAT_DIALOG_DATA);

  protected readonly loading = signal(true);
  protected readonly sending = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly recipients = signal<RfqShareRecipient[]>([]);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly includePrices = signal(false);
  protected readonly message = signal('');
  protected readonly attempted = signal(false);

  protected readonly allChosen = computed(() => this.recipients().length > 0 && this.chosen().size === this.recipients().length);

  /** What the recipients will see: one line per material, prices only when included. */
  protected readonly lines = computed(() => {
    const quotes = new Map(this.data.response.quotes.map((q) => [q.rfqItemId, q]));
    return this.data.rfq.items.map((i) => ({ item: i, quote: quotes.get(i.id) ?? null }));
  });

  protected readonly compliance = computed(() => {
    const req = new Map(this.data.rfq.compliances.map((c) => [c.id, c.requirement]));
    const answers = this.data.response.complianceAnswers;
    return {
      compliant: answers.filter((a) => a.compliant === true).length,
      nonCompliant: answers.filter((a) => a.compliant === false).map((a) => ({ requirement: req.get(a.rfqComplianceId) ?? '', remarks: a.remarks })),
    };
  });

  protected readonly technical = computed(() => this.data.response.deviations.filter((d) => d.category !== 'COMMERCIAL'));
  protected readonly commercial = computed(() => this.data.response.deviations.filter((d) => d.category === 'COMMERCIAL'));

  ngOnInit(): void {
    this.service.getShareRecipients(this.data.rfq.id).subscribe({
      next: (res) => { this.recipients.set(res.data ?? []); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(this.messageOf(err, 'Unable to load the material requisition users.'));
        this.loading.set(false);
      },
    });
  }

  protected toggle(userId: string, on: boolean): void {
    const next = new Set(this.chosen());
    if (on) next.add(userId); else next.delete(userId);
    this.chosen.set(next);
  }

  protected toggleAll(on: boolean): void {
    this.chosen.set(on ? new Set(this.recipients().map((r) => r.userId)) : new Set());
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }

  protected async send(): Promise<void> {
    this.attempted.set(true);
    if (!this.chosen().size) return;
    this.sending.set(true);
    try {
      const res = await lastValueFrom(this.service.shareResponse(this.data.rfq.id, this.data.response.id, {
        userIds: [...this.chosen()],
        includePrices: this.includePrices(),
        message: this.message().trim() || null,
      }));
      const r = res.data;
      this.snack.open(
        r.failed.length ? `Shared with ${r.sent.length}; the email to ${r.failed.join(', ')} failed` : res.message || 'Quotation shared',
        'OK', { duration: r.failed.length ? 7000 : 4000, ...(r.failed.length ? { panelClass: ['error-snackbar'] } : {}) },
      );
      this.ref.close(r);
    } catch (err) {
      this.snack.open(this.messageOf(err, 'Unable to share the quotation.'), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    } finally {
      this.sending.set(false);
    }
  }

  protected close(): void {
    this.ref.close(null);
  }

  private messageOf(err: unknown, fallback: string): string {
    const m = (err as HttpErrorResponse)?.error?.message;
    if (Array.isArray(m)) return m.join(' ');
    return typeof m === 'string' && m ? m : fallback;
  }
}
